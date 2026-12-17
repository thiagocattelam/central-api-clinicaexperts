// Ferramenta testar_api: só dentro de BASE_API, e PUT e PATCH só no que a própria conversa criou.
// O bloqueio é feito aqui, não no prompt.
import { mascarar, mascararTexto } from "./mascarar.ts";

export const BASE_API = "https://api.clinicaexperts.com.br/api/v1";

export const METODOS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type Metodo = (typeof METODOS)[number];
export type Requisicao = { metodo: Metodo; caminho: string; corpo?: string | null };

const TEMPO_LIMITE_MS = 15_000;
const MAX_BYTES = 2_000_000;
const MAX_CARACTERES = 20_000;

/** O que a conversa já testou e criou. `criados` guarda caminhos como "/rooms/7". */
export type Registro = { testes: { metodo: string; caminho: string; status: number }[]; criados: string[] };
export const novoRegistro = (): Registro => ({ testes: [], criados: [] });

export type ResultadoTeste = { ok: boolean; status?: number; conteudo: string };

/** Monta a URL ou lança erro se o caminho puder sair da base permitida. */
export function montarUrl(caminho: string): URL {
  if (!caminho.startsWith("/") || caminho.startsWith("//")) {
    throw new Error('O caminho deve começar com uma única "/", por exemplo "/recurso?page=1".');
  }
  if (/[\\#\s\u0000-\u001f]/.test(caminho)) {
    throw new Error("O caminho contém caracteres não permitidos.");
  }
  const rota = caminho.split("?")[0];
  // Barra "..", e também ponto, barra e "%" codificados, que o servidor poderia decodificar.
  if (rota.split("/").some((parte) => parte === "." || parte === "..") || /%(2e|2f|5c|25)/i.test(rota)) {
    throw new Error("O caminho não pode navegar para fora da base da API.");
  }
  const base = new URL(BASE_API);
  const url = new URL(BASE_API + caminho);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname + "/")) {
    throw new Error("Só é permitido acessar " + BASE_API);
  }
  return url;
}

export async function lerCorpo(resposta: Response): Promise<string | null> {
  if (!resposta.body) return "";
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const parte of resposta.body as unknown as AsyncIterable<Uint8Array>) {
    total += parte.length;
    if (total > MAX_BYTES) return null; // sair do laço cancela o download
    partes.push(parte);
  }
  return Buffer.concat(partes).toString("utf8");
}

function validarCorpo(metodo: Metodo, corpo?: string | null): void {
  if (!corpo) return;
  if (metodo === "GET" || metodo === "DELETE") throw new Error("Só POST, PUT e PATCH aceitam corpo.");
  try {
    JSON.parse(corpo);
  } catch {
    throw new Error("O corpo não é um JSON válido.");
  }
}

function validarAlvo(metodo: Metodo, url: URL, criados: string[]): void {
  if (metodo !== "PUT" && metodo !== "PATCH") return;
  const rota = url.pathname.slice(new URL(BASE_API).pathname.length);
  if (!criados.some((c) => rota === c || rota.startsWith(c + "/"))) {
    throw new Error(`${metodo} só é permitido em registro criado por você nesta conversa. Crie um com POST e use o identificador dele.`);
  }
}

/** Guarda o identificador devolvido por um POST, para liberar PUT e PATCH nesse registro. */
function registrarCriado(rota: string, corpo: unknown, criados: string[]): void {
  const raiz = corpo as { data?: unknown } | null;
  const dados = (raiz?.data ?? raiz) as { uuid?: unknown; id?: unknown } | null;
  for (const id of [dados?.uuid, dados?.id]) {
    if ((typeof id === "string" || typeof id === "number") && /^[\w-]+$/.test(String(id))) {
      criados.push(`${rota.replace(/\/$/, "")}/${id}`);
    }
  }
}

export async function testarApi(
  { metodo, caminho, corpo: envio }: Requisicao,
  sinal?: AbortSignal,
  registro: Registro = novoRegistro(),
): Promise<ResultadoTeste> {
  let url: URL;
  try {
    // Conferido também aqui, porque o valor vem da IA.
    if (!METODOS.includes(metodo)) throw new Error("Método não permitido. Use " + METODOS.join(", ") + ".");
    url = montarUrl(caminho);
    validarCorpo(metodo, envio);
    validarAlvo(metodo, url, registro.criados);
  } catch (erro) {
    return { ok: false, conteudo: `Bloqueado: ${(erro as Error).message}` };
  }

  const chave = process.env.CLINICA_EXPERTS_API_KEY;
  if (!chave) {
    return { ok: false, conteudo: "CLINICA_EXPERTS_API_KEY não configurada. Nenhum teste foi feito." };
  }

  try {
    const limite = AbortSignal.timeout(TEMPO_LIMITE_MS);
    const resposta = await fetch(url, {
      method: metodo,
      // Bearer conforme https://clinicaexperts.readme.io/reference/introduction
      headers: {
        Authorization: `Bearer ${chave}`,
        Accept: "application/json",
        ...(envio ? { "Content-Type": "application/json" } : {}),
      },
      body: envio || undefined,
      redirect: "manual", // um redirecionamento poderia levar a chave para outro endereço
      cache: "no-store",
      signal: sinal ? AbortSignal.any([sinal, limite]) : limite,
    });
    registro.testes.push({ metodo, caminho, status: resposta.status });
    const corpo = await lerCorpo(resposta);
    if (corpo === null) {
      return { ok: false, status: resposta.status, conteudo: `HTTP ${resposta.status}. Resposta grande demais; use paginação ou filtros.` };
    }

    let texto: string;
    try {
      const json: unknown = JSON.parse(corpo);
      if (metodo === "POST" && resposta.ok) registrarCriado(caminho.split("?")[0], json, registro.criados);
      texto = JSON.stringify(mascarar(json), null, 1);
    } catch {
      texto = mascararTexto(corpo);
    }
    texto = texto.replaceAll(chave, "[chave oculta]");
    const cortado = texto.length > MAX_CARACTERES;
    return {
      ok: resposta.ok,
      status: resposta.status,
      conteudo:
        `${metodo} ${url.pathname}${url.search}\nHTTP ${resposta.status}\n` +
        `Content-Type: ${resposta.headers.get("content-type") ?? "não informado"}\n\n` +
        texto.slice(0, MAX_CARACTERES) +
        (cortado ? "\n[resposta cortada: havia mais conteúdo]" : ""),
    };
  } catch (erro) {
    if (sinal?.aborted) throw erro;
    const motivo = (erro as Error).name === "TimeoutError" ? "tempo esgotado" : "falha de conexão";
    const alerta = metodo === "GET" ? "" : " A operação pode ter sido feita mesmo assim: confira com GET antes de repetir.";
    return { ok: false, conteudo: `A API não respondeu (${motivo}). Isso não confirma nem nega nada sobre o endpoint.${alerta}` };
  }
}
