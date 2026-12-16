// Ferramenta consultar_documentacao: lê, na hora, só páginas da documentação oficial.
// O bloqueio é feito aqui, não no prompt. Nenhuma chave é enviada.
import { lerCorpo } from "./testar-api.ts";

export const BASE_DOCUMENTACAO = "https://clinicaexperts.readme.io/reference/";
export const INDICE = "llms.txt";

const TEMPO_LIMITE_MS = 15_000;
const MAX_CARACTERES = 60_000;

export type ResultadoConsulta = { ok: boolean; status?: number; conteudo: string };
type Objeto = Record<string, unknown>;

const ehObjeto = (v: unknown): v is Objeto => typeof v === "object" && v !== null && !Array.isArray(v);

/** Junta em `achados` os componentes citados por `valor`, inclusive os citados por outros componentes. */
function juntarReferencias(valor: unknown, componentes: Objeto, achados: Objeto): void {
  if (Array.isArray(valor)) {
    for (const v of valor) juntarReferencias(v, componentes, achados);
    return;
  }
  if (!ehObjeto(valor)) return;
  for (const [chave, v] of Object.entries(valor)) {
    const partes = chave === "$ref" && typeof v === "string" ? /^#\/components\/([^/]+)\/([^/]+)$/.exec(v) : null;
    if (!partes) {
      juntarReferencias(v, componentes, achados);
      continue;
    }
    const [, tipo, nome] = partes;
    const alvo = (componentes[tipo] as Objeto | undefined)?.[nome];
    const grupo = (achados[tipo] ??= {}) as Objeto;
    if (alvo === undefined || nome in grupo) continue;
    grupo[nome] = alvo;
    juntarReferencias(alvo, componentes, achados);
  }
}

/**
 * Cada página de webhook traz a definição de todos os webhooks. Deixa só a operação
 * da página e o que ela cita. Se não reconhecer o formato, devolve o texto original.
 */
export function resumirPagina(pagina: string, texto: string): string {
  return texto.replace(/```json\s*\n([\s\S]*?)\n```/g, (original, json: string) => {
    let definicao: unknown;
    try {
      definicao = JSON.parse(json);
    } catch {
      return original;
    }
    if (!ehObjeto(definicao) || !ehObjeto(definicao.webhooks)) return original;
    const daPagina = Object.entries(definicao.webhooks).filter(
      ([, metodos]) =>
        ehObjeto(metodos) &&
        Object.values(metodos).some(
          (o) => ehObjeto(o) && typeof o.operationId === "string" && o.operationId.toLowerCase() === pagina,
        ),
    );
    if (daPagina.length === 0) return original;
    const webhooks = Object.fromEntries(daPagina);
    const components: Objeto = {};
    juntarReferencias(webhooks, ehObjeto(definicao.components) ? definicao.components : {}, components);
    return "```json\n" + JSON.stringify({ ...definicao, webhooks, components }, null, 1) + "\n```";
  });
}

export async function consultarDocumentacao(pagina: string, sinal?: AbortSignal): Promise<ResultadoConsulta> {
  // Só o nome da página: sem barra, ponto ou "%", não há como sair da base.
  if (pagina !== INDICE && !/^[a-z0-9_-]+$/.test(pagina)) {
    return { ok: false, conteudo: `Bloqueado: use "${INDICE}" ou o nome de uma página do índice, sem endereço e sem ".md".` };
  }
  const url = BASE_DOCUMENTACAO + (pagina === INDICE ? INDICE : `${pagina}.md`);
  try {
    const limite = AbortSignal.timeout(TEMPO_LIMITE_MS);
    const resposta = await fetch(url, {
      redirect: "manual",
      cache: "no-store",
      signal: sinal ? AbortSignal.any([sinal, limite]) : limite,
    });
    const { status } = resposta;
    if (!resposta.ok) {
      await resposta.body?.cancel();
      return { ok: false, status, conteudo: `HTTP ${status} em ${url}. Confira o nome no índice. Isso não prova que o recurso não existe.` };
    }
    const corpo = await lerCorpo(resposta);
    if (corpo === null) return { ok: false, status, conteudo: "Página grande demais para ler." };
    const texto = resumirPagina(pagina, corpo);
    return {
      ok: true,
      status,
      conteudo:
        `${url}\n\n${texto.slice(0, MAX_CARACTERES)}` +
        (texto.length > MAX_CARACTERES ? "\n[página cortada: havia mais conteúdo]" : ""),
    };
  } catch (erro) {
    if (sinal?.aborted) throw erro;
    const motivo = (erro as Error).name === "TimeoutError" ? "tempo esgotado" : "falha de conexão";
    return { ok: false, conteudo: `A documentação não respondeu (${motivo}). Nada foi confirmado.` };
  }
}
