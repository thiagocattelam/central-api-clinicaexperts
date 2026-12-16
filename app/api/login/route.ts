import { cookies } from "next/headers";
import { COOKIE_SESSAO, criarSessao, DURACAO_SESSAO_S, senhaCorreta } from "../../../lib/sessao.ts";

export const runtime = "nodejs";

// Limite geral do processo: o IP informado por proxies pode ser forjado.
const JANELA_MS = 10 * 60 * 1000;
const MAX_FALHAS = 20;
let falhas: number[] = [];

export async function POST(req: Request) {
  falhas = falhas.filter((t) => Date.now() - t < JANELA_MS);
  if (falhas.length >= MAX_FALHAS) {
    return Response.json({ mensagem: "Muitas tentativas. Aguarde alguns minutos." }, { status: 429 });
  }
  const dados = (await req.json().catch(() => null)) as { senha?: unknown } | null;
  if (typeof dados?.senha !== "string" || !senhaCorreta(dados.senha)) {
    falhas.push(Date.now());
    return Response.json({ mensagem: "Senha incorreta." }, { status: 401 });
  }
  const https = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol).startsWith("https");
  (await cookies()).set(COOKIE_SESSAO, criarSessao(), {
    httpOnly: true,
    sameSite: "strict",
    secure: https,
    path: "/",
    maxAge: DURACAO_SESSAO_S,
  });
  return Response.json({ ok: true });
}
