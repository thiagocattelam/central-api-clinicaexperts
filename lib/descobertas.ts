// Memória da IA: o que ela confirmou testando a API, uma linha por item na tabela descobertas.
import type { Descoberta as Linha } from "../infra/generated/client.ts";
import { db, semNulo } from "./db.ts";
import { mascararTexto } from "./mascarar.ts";
import type { Registro } from "./testar-api.ts";

const MAX_TEXTO = 400;
const MAX_TOTAL = 40_000; // vai em todas as conversas: o tamanho pesa no custo
const CABECALHO = `# Descobertas da IA

Salvas pela própria IA depois de testar na clínica de testes. Corrija ou apague qualquer linha que estiver errada.
`;

export type Descoberta = { texto: string; metodo: string; caminho: string; substitui?: string | null };
export type ResultadoDescoberta = { ok: boolean; id?: string; conteudo: string };

const formatar = ({ id, data, metodo, caminho, status, texto }: Linha) =>
  `- D${id} (${data.toISOString().slice(0, 10).split("-").reverse().join("/")}, ${metodo} ${caminho} → ${status}): ${texto}`;

const montar = (linhas: Linha[]) => (linhas.length ? `${CABECALHO}\n${linhas.map(formatar).join("\n")}\n` : "");

/** Todas as descobertas no texto que vai para a IA. */
export async function lerDescobertas(): Promise<string> {
  return montar(await db().descoberta.findMany({ orderBy: { id: "asc" } }));
}

const UUID = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/gi;

/** Uma linha, sem tags, identificadores, dados pessoais nem chaves. */
function limpar(texto: string): string {
  let limpo = semNulo(texto).replace(/[<>]/g, "").replace(/\s+/g, " ").trim().replace(UUID, "{uuid}");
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

/** Grava uma descoberta, se o teste citado tiver mesmo acontecido na conversa. */
export async function salvarDescoberta(d: Descoberta, registro: Registro): Promise<ResultadoDescoberta> {
  const recusar = (conteudo: string) => ({ ok: false, conteudo: `Não salva: ${conteudo}` });
  const teste = registro.testes.findLast((t) => t.metodo === d.metodo && t.caminho === d.caminho);
  if (!teste) return recusar("não há teste com este método e caminho nesta conversa. Informe-os exatamente como no teste.");
  if (!serveDeProva(teste.status)) return recusar(`HTTP ${teste.status} não confirma como a API funciona.`);
  const texto = limpar(d.texto);
  if (!texto) return recusar("o texto está vazio.");
  if (texto.length > MAX_TEXTO) return recusar(`resuma em até ${MAX_TEXTO} caracteres.`);

  const substituida = d.substitui ? Number(/^D(\d{1,9})$/.exec(d.substitui)?.[1] ?? 0) : undefined;
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); // AAAA-MM-DD

  return db().$transaction(async (t) => {
    // Uma gravação por vez, em todas as instâncias: o próximo número e o limite dependem das outras linhas.
    await t.$executeRaw`select pg_advisory_xact_lock(hashtext('descobertas'))`;
    const atuais = await t.descoberta.findMany({ orderBy: { id: "asc" } });
    if (substituida !== undefined && !atuais.some((l) => l.id === substituida)) {
      return recusar(`a descoberta ${limpar(d.substitui!)} não existe.`);
    }
    const outras = atuais.filter((l) => l.id !== substituida);
    if (outras.some((l) => l.texto === texto)) return recusar("já existe uma igual.");
    const id = substituida ?? Math.max(0, ...atuais.map((l) => l.id)) + 1;
    const linha: Linha = {
      id, data: new Date(hoje), metodo: d.metodo, caminho: resumirCaminho(d.caminho), status: teste.status, texto,
    };
    if (montar([...outras, linha]).length > MAX_TOTAL) {
      return recusar("a lista está cheia. Avise na nota interna que a equipe precisa revisá-la.");
    }
    await t.descoberta.upsert({ where: { id }, create: linha, update: linha });
    return { ok: true, id: `D${id}`, conteudo: `Salva como D${id}.` };
  });
}
