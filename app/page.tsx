import { cookies } from "next/headers";
import { Chat } from "../components/Chat.tsx";
import { Login } from "../components/Login.tsx";
import { acessoPermitido, COOKIE_SESSAO, modoAcesso } from "../lib/sessao.ts";
import { COOKIE_TEMA, lerTema } from "../lib/tema.ts";

export default async function Pagina() {
  const recebidos = await cookies();
  const cookie = recebidos.get(COOKIE_SESSAO)?.value;
  if (modoAcesso() === "bloqueado") {
    return (
      <main className="login">
        <h1>Central da API</h1>
        <p>Acesso bloqueado: defina SENHA_ACESSO no servidor e reinicie o app.</p>
      </main>
    );
  }
  return acessoPermitido(cookie) ? <Chat tema={lerTema(recebidos.get(COOKIE_TEMA)?.value)} /> : <Login />;
}
