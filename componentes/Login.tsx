"use client";

import { useState, type FormEvent } from "react";

export function Login() {
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const senha = new FormData(e.currentTarget).get("senha");
    setEnviando(true);
    setErro("");
    try {
      const r = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senha }),
      });
      if (r.ok) return window.location.reload();
      setErro((await r.json()).mensagem);
    } catch {
      setErro("Não foi possível conectar ao servidor.");
    }
    setEnviando(false);
  }

  return (
    <main className="login">
      <div>
        <h1>Central da API</h1>
        <p className="suave">Suporte Clínica Experts</p>
      </div>
      <form onSubmit={entrar}>
        <label htmlFor="senha">Senha de acesso</label>
        <input id="senha" name="senha" type="password" autoComplete="current-password" required autoFocus />
        <button className="principal" disabled={enviando}>Entrar</button>
        {erro && <p className="erro" role="alert">{erro}</p>}
      </form>
    </main>
  );
}
