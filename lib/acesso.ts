import { cookies } from "next/headers";
import { acessoPermitido, COOKIE_SESSAO } from "./sessao.ts";

export const falha = (status: number, mensagem: string) => Response.json({ mensagem }, { status });

/** Devolve a resposta de recusa, ou undefined se o acesso for permitido. */
export async function recusarSemAcesso(): Promise<Response | undefined> {
  if (acessoPermitido((await cookies()).get(COOKIE_SESSAO)?.value)) return undefined;
  return falha(401, "Sessão expirada. Recarregue a página e entre de novo.");
}
