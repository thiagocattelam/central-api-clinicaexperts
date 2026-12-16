import { falha, recusarSemAcesso } from "../../../../lib/acesso.ts";
import { buscarConversa, excluirConversa } from "../../../../lib/conversas.ts";
import type { ConversaSalva } from "../../../../lib/eventos.ts";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Contexto) {
  const recusa = await recusarSemAcesso();
  if (recusa) return recusa;
  const conversa = await buscarConversa((await params).id);
  if (!conversa) return falha(404, "Esta conversa não existe mais.");
  const { id, titulo, usadaEm, trocas } = conversa;
  return Response.json({ id, titulo, usadaEm, trocas } satisfies ConversaSalva, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_req: Request, { params }: Contexto) {
  const recusa = await recusarSemAcesso();
  if (recusa) return recusa;
  const { id } = await params;
  if ((await buscarConversa(id))?.ocupada) return falha(409, "Esta conversa está recebendo uma resposta. Aguarde e tente de novo.");
  await excluirConversa(id);
  return Response.json({ ok: true });
}
