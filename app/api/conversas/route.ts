import { recusarSemAcesso } from "../../../lib/acesso.ts";
import { listarConversas } from "../../../lib/conversas.ts";

export const runtime = "nodejs";

export async function GET() {
  return (await recusarSemAcesso()) ?? Response.json(await listarConversas(), { headers: { "Cache-Control": "no-store" } });
}
