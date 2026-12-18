// Conversas no Postgres. Nada fica em memória entre requisições: várias instâncias podem atender a mesma conversa.
import { createHash, randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "../infra/generated/client.ts";
import { db, semNulo } from "./db.ts";
import { carregarConhecimento } from "./conhecimento.ts";
import type { ConversaSalva, ResumoConversa, TrocaSalva } from "./eventos.ts";
import { novoRegistro, type Registro } from "./testar-api.ts";

/** Uma conversa presa por esta requisição, até salvarTroca ou liberarConversa. */
export type Conversa = {
  id: string;
  titulo: string;
  sistema: string;
  mensagens: Anthropic.Beta.Messages.BetaMessageParam[];
  trocas: TrocaSalva[];
  registro: Registro;
  /** Prazo da trava. Também prova que ela ainda é desta requisição. */
  ocupadaAte: Date;
};

const MAX_TITULO = 70;
const UM_DIA_MS = 24 * 60 * 60_000;
/** Só conta se o processo cair sem soltar a conversa. Precisa ser maior que a resposta mais demorada. */
const PRAZO_DA_TRAVA_MS = 15 * 60_000;
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;

const json = (valor: unknown) => valor as Prisma.InputJsonValue;
const hash = (texto: string) => createHash("sha256").update(texto).digest("hex");
const livre = () => ({ OR: [{ ocupadaAte: null }, { ocupadaAte: { lt: new Date() } }] });
const novoPrazo = () => new Date(Date.now() + PRAZO_DA_TRAVA_MS);

/** Já nasce presa. Sem título, não aparece no histórico até a primeira resposta. */
export async function criarConversa(): Promise<Conversa> {
  const sistema = await carregarConhecimento();
  const conversa: Conversa = {
    id: randomUUID(), titulo: "", sistema, mensagens: [], trocas: [], registro: novoRegistro(), ocupadaAte: novoPrazo(),
  };
  const { id, titulo, registro, ocupadaAte } = conversa;
  await db().conversa.create({
    data: { id, titulo, mensagens: [], trocas: [], registro: json(registro), usadaEm: new Date(), ocupadaAte },
  });
  return conversa;
}

/** Exclui as que nunca tiveram resposta: depois de um dia, não servem para nada. */
export async function limparVazias(): Promise<void> {
  await db().conversa.deleteMany({ where: { titulo: "", usadaEm: { lt: new Date(Date.now() - UM_DIA_MS) }, ...livre() } });
}

/** O raciocínio do Claude só vale com as instruções de quando foi gerado: com outras, a API pode recusar a conversa. */
function semRaciocinio(mensagens: Conversa["mensagens"]): Conversa["mensagens"] {
  return mensagens.map((m) =>
    m.role === "assistant" && Array.isArray(m.content)
      ? { ...m, content: m.content.filter((b) => b.type !== "thinking" && b.type !== "redacted_thinking") }
      : m,
  );
}

/** Prende a conversa para responder, com o conhecimento atual. */
export async function ocuparConversa(id: string): Promise<Conversa | "ocupada" | undefined> {
  if (!UUID.test(id)) return undefined; // o Postgres recusa outro formato com erro
  const sistema = await carregarConhecimento();
  const ocupadaAte = novoPrazo();
  // Um único UPDATE: de duas requisições simultâneas, só uma consegue.
  const { count } = await db().conversa.updateMany({ where: { id, ...livre() }, data: { ocupadaAte } });
  const salva = await db().conversa.findUnique({ where: { id } });
  if (!salva) return undefined;
  if (count === 0) return "ocupada";
  const mensagens = salva.mensagens as unknown as Conversa["mensagens"];
  return {
    id,
    titulo: salva.titulo,
    sistema,
    mensagens: salva.sistemaHash === hash(sistema) ? mensagens : semRaciocinio(mensagens),
    trocas: salva.trocas as unknown as TrocaSalva[],
    registro: (salva.registro as unknown as Registro | null) ?? novoRegistro(),
    ocupadaAte,
  };
}

/** Só para mostrar na tela. */
export async function lerConversa(id: string): Promise<ConversaSalva | undefined> {
  if (!UUID.test(id)) return undefined;
  const c = await db().conversa.findUnique({ where: { id }, select: { titulo: true, usadaEm: true, trocas: true } });
  return c ? { id, titulo: c.titulo, usadaEm: c.usadaEm.getTime(), trocas: c.trocas as unknown as TrocaSalva[] } : undefined;
}

// Ao colar de uma lista numerada, o número pode vir sozinho na primeira linha ("1\nOi! Tenho...").
const NUMERO_DA_LISTA = /^\s*\d{1,2}[.)]?[ \t]*\r?\n\s*(?=\S)/;

export function tituloDe(pergunta: string): string {
  const linha = semNulo(pergunta).replace(NUMERO_DA_LISTA, "").replace(/\s+/g, " ").trim();
  return linha.length > MAX_TITULO ? linha.slice(0, MAX_TITULO - 1).trimEnd() + "…" : linha;
}

/** Acrescenta a troca concluída, grava e solta a conversa. */
export async function salvarTroca(conversa: Conversa, troca: TrocaSalva): Promise<void> {
  conversa.trocas.push(troca);
  conversa.titulo ||= tituloDe(troca.pergunta);
  const { id, titulo, sistema, mensagens, trocas, registro, ocupadaAte } = conversa;
  const { count } = await db().conversa.updateMany({
    where: { id, ocupadaAte }, // se a trava venceu e outra requisição a pegou, não sobrescreve
    data: {
      titulo, mensagens: json(mensagens), trocas: json(trocas), registro: json(registro),
      sistemaHash: hash(sistema), usadaEm: new Date(), ocupadaAte: null,
    },
  });
  if (count === 0) throw new Error("a conversa foi excluída ou a trava venceu.");
}

/** Solta a conversa sem resposta. O registro fica: o que a IA já criou na API continua existindo. */
export async function liberarConversa({ id, registro, ocupadaAte }: Conversa): Promise<void> {
  await db().conversa.updateMany({ where: { id, ocupadaAte }, data: { registro: json(registro), ocupadaAte: null } });
}

export async function listarConversas(): Promise<ResumoConversa[]> {
  const lidas = await db().conversa.findMany({
    where: { titulo: { not: "" } }, select: { id: true, titulo: true, usadaEm: true }, orderBy: { usadaEm: "desc" },
  });
  return lidas.map((c) => ({ ...c, usadaEm: c.usadaEm.getTime() }));
}

/** Devolve false, sem excluir, se a conversa estiver recebendo uma resposta. */
export async function excluirConversa(id: string): Promise<boolean> {
  if (!UUID.test(id)) return true;
  const { count } = await db().conversa.deleteMany({ where: { id, ...livre() } });
  return count > 0 || (await db().conversa.count({ where: { id } })) === 0;
}
