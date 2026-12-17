// Conversas em uso ficam em memória e cada resposta concluída é gravada em disco,
// um JSON por conversa. Exige um único processo, sem serverless.
import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { carregarConhecimento } from "./conhecimento.ts";
import type { ResumoConversa, TrocaSalva } from "./eventos.ts";
import { novoRegistro, type Registro } from "./testar-api.ts";

export type Conversa = {
  id: string;
  titulo: string;
  sistema: string;
  mensagens: Anthropic.Beta.Messages.BetaMessageParam[];
  trocas: TrocaSalva[];
  registro: Registro;
  ocupada: boolean;
  usadaEm: number;
};
type Arquivo = Pick<Conversa, "id" | "titulo" | "mensagens" | "trocas" | "usadaEm"> & { registro?: Registro };

const MAX_EM_MEMORIA = 200;
const MAX_TITULO = 70;
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;

const pasta = () => process.env.PASTA_CONVERSAS || path.join(process.cwd(), "dados", "conversas");
const arquivoDe = (id: string) => path.join(pasta(), `${id}.json`);

// No globalThis para sobreviver ao recarregamento de módulos em desenvolvimento.
const global = globalThis as typeof globalThis & { __conversas?: Map<string, Conversa> };
const conversas = (global.__conversas ??= new Map());

function guardar(conversa: Conversa): Conversa {
  const livres = [...conversas.values()].filter((c) => !c.ocupada).sort((a, b) => a.usadaEm - b.usadaEm);
  for (const c of livres) {
    if (conversas.size < MAX_EM_MEMORIA) break;
    conversas.delete(c.id);
  }
  conversas.set(conversa.id, conversa);
  return conversa;
}

export async function criarConversa(): Promise<Conversa> {
  const sistema = await carregarConhecimento();
  return guardar({
    id: randomUUID(), titulo: "", sistema, mensagens: [], trocas: [], registro: novoRegistro(), ocupada: false, usadaEm: Date.now(),
  });
}

async function ler(id: string): Promise<Arquivo | undefined> {
  try {
    return JSON.parse(await readFile(arquivoDe(id), "utf8")) as Arquivo;
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("[conversas] arquivo ilegível:", id, (erro as Error).name);
    }
    return undefined;
  }
}

/** O raciocínio do Claude só vale com as instruções de quando foi gerado: com outras, a API pode recusar a conversa. */
function semRaciocinio(mensagens: Conversa["mensagens"]): Conversa["mensagens"] {
  return mensagens.map((m) =>
    m.role === "assistant" && Array.isArray(m.content)
      ? { ...m, content: m.content.filter((b) => b.type !== "thinking" && b.type !== "redacted_thinking") }
      : m,
  );
}

/** Busca na memória e, se não estiver lá, no disco, com o conhecimento atual. */
export async function buscarConversa(id: string): Promise<Conversa | undefined> {
  // O id vira nome de arquivo: só aceita UUID.
  if (!UUID.test(id)) return undefined;
  const emMemoria = conversas.get(id);
  if (emMemoria) return emMemoria;
  const salva = await ler(id);
  if (!salva) return undefined;
  const sistema = await carregarConhecimento();
  // Outra requisição pode ter carregado a mesma conversa enquanto esta lia o disco.
  return conversas.get(id) ?? guardar({ ...salva, mensagens: semRaciocinio(salva.mensagens), registro: salva.registro ?? novoRegistro(), sistema, ocupada: false });
}

// Ao colar de uma lista numerada, o número pode vir sozinho na primeira linha ("1\nOi! Tenho...").
const NUMERO_DA_LISTA = /^\s*\d{1,2}[.)]?[ \t]*\r?\n\s*(?=\S)/;

export function tituloDe(pergunta: string): string {
  const linha = pergunta.replace(NUMERO_DA_LISTA, "").replace(/\s+/g, " ").trim();
  return linha.length > MAX_TITULO ? linha.slice(0, MAX_TITULO - 1).trimEnd() + "…" : linha;
}

/** Acrescenta a troca concluída e grava a conversa. */
export async function salvarTroca(conversa: Conversa, troca: TrocaSalva): Promise<void> {
  conversa.trocas.push(troca);
  conversa.titulo ||= tituloDe(troca.pergunta);
  conversa.usadaEm = Date.now();
  const { id, titulo, mensagens, trocas, registro, usadaEm } = conversa;
  const dados: Arquivo = { id, titulo, mensagens, trocas, registro, usadaEm };
  await mkdir(pasta(), { recursive: true, mode: 0o700 });
  // Grava ao lado e renomeia, para uma queda no meio não corromper o histórico.
  const temporario = arquivoDe(id) + ".tmp";
  await writeFile(temporario, JSON.stringify(dados), { mode: 0o600 });
  await rename(temporario, arquivoDe(id));
}

export async function listarConversas(): Promise<ResumoConversa[]> {
  const nomes = await readdir(pasta()).catch((erro: NodeJS.ErrnoException) => {
    if (erro.code === "ENOENT") return [];
    throw erro;
  });
  const ids = nomes.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5)).filter((id) => UUID.test(id));
  const lidas = await Promise.all(ids.map(ler));
  return lidas
    .filter((c) => c !== undefined)
    .map(({ id, titulo, usadaEm }) => ({ id, titulo, usadaEm }))
    .sort((a, b) => b.usadaEm - a.usadaEm);
}

export async function excluirConversa(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  conversas.delete(id);
  await rm(arquivoDe(id), { force: true });
}
