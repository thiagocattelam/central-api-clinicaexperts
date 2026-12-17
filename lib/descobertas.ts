// Memória da IA: o que ela confirmou testando a API, um item por linha, para usar em conversas futuras.
// O arquivo fica em dados/, fora do Git, e pode ser editado à mão. Exige um único processo.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { mascararTexto } from "./mascarar.ts";
import type { Registro } from "./testar-api.ts";

const MAX_TEXTO = 400;
const MAX_ARQUIVO = 40_000; // vai em todas as conversas: o tamanho pesa no custo
const CABECALHO = `# Descobertas da IA

Salvas pela própria IA depois de testar na clínica de testes. Corrija ou apague qualquer linha que estiver errada.
`;

export type Descoberta = { texto: string; metodo: string; caminho: string; substitui?: string | null };
export type ResultadoDescoberta = { ok: boolean; id?: string; conteudo: string };

const arquivo = () => process.env.ARQUIVO_DESCOBERTAS || path.join(process.cwd(), "dados", "descobertas.md");

export async function lerDescobertas(): Promise<string> {
  try {
    return await readFile(arquivo(), "utf8");
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw erro;
  }
}

const UUID = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/gi;

/** Uma linha, sem tags, identificadores, dados pessoais nem chaves. */
function limpar(texto: string): string {
  let limpo = texto.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().replace(UUID, "{uuid}");
  for (const chave of [process.env.CLINICA_EXPERTS_API_KEY, process.env.ANTHROPIC_API_KEY]) {
    if (chave) limpo = limpo.replaceAll(chave, "[chave oculta]");
  }
  return mascararTexto(limpo);
}

/** Só os nomes dos parâmetros: os valores podem ser de uma pessoa. */
function resumirCaminho(caminho: string): string {
  const [rota, query] = caminho.split("?");
  const nomes = query ? "?" + [...new Set(new URLSearchParams(query).keys())].join("&") : "";
  return limpar(rota.replace(/\/\d+(?=\/|$)/g, "/{id}") + nomes);
}

/** 404 não prova que algo não existe; 401, 403, 429 e 5xx dizem mais da chave ou do momento. */
const serveDeProva = (status: number) => (status >= 200 && status < 300) || [400, 409, 422].includes(status);

let fila: Promise<unknown> = Promise.resolve();

/** Grava uma descoberta, se o teste citado tiver mesmo acontecido na conversa. */
export function salvarDescoberta(d: Descoberta, registro: Registro): Promise<ResultadoDescoberta> {
  const tarefa = fila.then(() => gravar(d, registro));
  fila = tarefa.catch(() => {}); // uma falha não trava as próximas
  return tarefa;
}

async function gravar(d: Descoberta, registro: Registro): Promise<ResultadoDescoberta> {
  const recusar = (conteudo: string) => ({ ok: false, conteudo: `Não salva: ${conteudo}` });
  const teste = registro.testes.findLast((t) => t.metodo === d.metodo && t.caminho === d.caminho);
  if (!teste) return recusar("não há teste com este método e caminho nesta conversa. Informe-os exatamente como no teste.");
  if (!serveDeProva(teste.status)) return recusar(`HTTP ${teste.status} não confirma como a API funciona.`);
  const texto = limpar(d.texto);
  if (!texto) return recusar("o texto está vazio.");
  if (texto.length > MAX_TEXTO) return recusar(`resuma em até ${MAX_TEXTO} caracteres.`);

  const atual = (await lerDescobertas()) || CABECALHO + "\n";
  const ids = [...atual.matchAll(/^- D(\d+) /gm)].map((m) => Number(m[1]));
  const id = d.substitui || `D${Math.max(0, ...ids) + 1}`;
  const data = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const linha = `- ${id} (${data}, ${d.metodo} ${resumirCaminho(d.caminho)} → ${teste.status}): ${texto}`;

  let novo: string;
  if (d.substitui) {
    const linhas = atual.split("\n");
    const i = /^D\d+$/.test(d.substitui) ? linhas.findIndex((l) => l.startsWith(`- ${d.substitui} `)) : -1;
    if (i < 0) return recusar(`a descoberta ${limpar(d.substitui)} não existe.`);
    linhas[i] = linha;
    novo = linhas.join("\n");
  } else {
    if (atual.includes(`): ${texto}\n`)) return recusar("já existe uma igual.");
    novo = atual.trimEnd() + "\n" + (ids.length ? "" : "\n") + linha + "\n";
  }
  if (novo.length > MAX_ARQUIVO) return recusar("o arquivo está cheio. Avise na nota interna que a equipe precisa revisá-lo.");

  await mkdir(path.dirname(arquivo()), { recursive: true, mode: 0o700 });
  const temporario = arquivo() + ".tmp";
  await writeFile(temporario, novo, { mode: 0o600 });
  await rename(temporario, arquivo());
  return { ok: true, id, conteudo: `Salva como ${id}.` };
}
