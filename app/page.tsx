import { cookies } from "next/headers";
import { Chat } from "../componentes/Chat.tsx";
import { Login } from "../componentes/Login.tsx";
import { acessoPermitido, COOKIE_SESSAO, modoAcesso } from "../lib/sessao.ts";

export default async function Pagina() {
  const cookie = (await cookies()).get(COOKIE_SESSAO)?.value;
  if (modoAcesso() === "bloqueado") {
    return (
      <main className="login">
        <h1>Central da API</h1>
        <p>Acesso bloqueado: defina SENHA_ACESSO no servidor e reinicie o app.</p>
      </main>
    );
  }
  return acessoPermitido(cookie) ? <Chat /> : <Login />;
}
