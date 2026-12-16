import { createHmac, timingSafeEqual } from "node:crypto";

export const COOKIE_SESSAO = "central_sessao";
export const DURACAO_SESSAO_S = 12 * 60 * 60;

type Acesso = "livre" | "senha" | "bloqueado";

/** Sem SENHA_ACESSO: livre em desenvolvimento, bloqueado em produção. */
export function modoAcesso(): Acesso {
  if (process.env.SENHA_ACESSO) return "senha";
  return process.env.NODE_ENV === "production" ? "bloqueado" : "livre";
}

const assinar = (texto: string) =>
  createHmac("sha256", process.env.SENHA_ACESSO ?? "").update(texto).digest();

const iguais = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);

export function senhaCorreta(senha: string): boolean {
  const esperada = process.env.SENHA_ACESSO;
  if (!esperada) return false;
  return iguais(assinar("senha:" + senha), assinar("senha:" + esperada));
}

export function criarSessao(agora = Date.now()): string {
  const expira = String(agora + DURACAO_SESSAO_S * 1000);
  return `${expira}.${assinar("sessao:" + expira).toString("hex")}`;
}

export function acessoPermitido(cookie: string | undefined, agora = Date.now()): boolean {
  const modo = modoAcesso();
  if (modo !== "senha") return modo === "livre";
  const [expira, assinatura] = (cookie ?? "").split(".");
  if (!expira || !assinatura || !(Number(expira) > agora)) return false;
  return iguais(Buffer.from(assinatura, "hex"), assinar("sessao:" + expira));
}
