import { falha, recusarSemAcesso } from "../../../../lib/acesso.ts";
import { excluirConversa, lerConversa } from "../../../../lib/conversas.ts";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Contexto) {
  const recusa = await recusarSemAcesso();
  if (recusa) return recusa;
  const conversa = await lerConversa((await params).id);
  if (!conversa) return falha(404, "Esta conversa não existe mais.");
  return Response.json(conversa, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_req: Request, { params }: Contexto) {
  const recusa = await recusarSemAcesso();
  if (recusa) return recusa;
  if (!(await excluirConversa((await params).id))) return falha(409, "Esta conversa está recebendo uma resposta. Aguarde e tente de novo.");
  return Response.json({ ok: true });
}
