"use client";

import { memo, useState } from "react";
import type { Custo, TrocaSalva } from "../lib/eventos.ts";
import { resumirTestes, separarNota, separarResposta } from "../lib/resposta.ts";

export type Troca = TrocaSalva & {
  estado: "gerando" | "pronta" | "erro";
  aviso?: string;
  erro?: string;
};

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Fora de HTTPS ou localhost, a API de área de transferência não existe.
    const campo = document.createElement("textarea");
    campo.value = texto;
    campo.style.position = "fixed";
    campo.style.opacity = "0";
    document.body.append(campo);
    campo.select();
    const ok = document.execCommand("copy");
    campo.remove();
    return ok;
  }
}

function MensagemCliente({ texto, pronta }: { texto: string; pronta: boolean }) {
  const [aviso, setAviso] = useState("Copiar");
  async function copiar() {
    setAviso((await copiarTexto(texto)) ? "Copiado" : "Falhou: copie à mão");
    setTimeout(() => setAviso("Copiar"), 2000);
  }
  return (
    <section className="cliente">
      <header>
        <strong>Mensagem para o cliente</strong>
        <button className="principal" onClick={copiar} disabled={!pronta} aria-live="polite">{aviso}</button>
      </header>
      <p className="texto">{texto}</p>
    </section>
  );
}

const numero = (n: number) => n.toLocaleString("pt-BR");

function CustoDaResposta({ custo }: { custo: Custo }) {
  const usd = custo.usd.toLocaleString("pt-BR", { minimumFractionDigits: 4, maximumFractionDigits: 6 });
  return (
    <details className="custo">
      <summary>
        {custo.parcial ? "Custo: pelo menos" : "Custo:"} US$ {usd} · {numero(custo.chamadas)} {custo.chamadas === 1 ? "chamada" : "chamadas"}
      </summary>
      <p>
        Tokens: {numero(custo.entrada)} de entrada, {numero(custo.cacheGravado)} gravados em cache, {numero(custo.cacheLido)} lidos
        do cache e {numero(custo.saida)} de saída. Calculado pela tabela de preços, sem impostos.
      </p>
    </details>
  );
}

/** Com memo, digitar ou receber um trecho novo não processa de novo as respostas que não mudaram. */
export const Resposta = memo(function Resposta({ troca }: { troca: Troca }) {
  const partes = separarResposta(troca.texto);
  const ultimo = troca.testes.at(-1);
  return (
    <article className="resposta">
      {troca.testes.length > 0 && (
        <details className="testes">
          <summary>{resumirTestes(troca.testes)}</summary>
          <ul>
            {troca.testes.map((t, i) => (
              <li key={i}><code>{t.metodo} {t.caminho}</code> <span>{t.resultado}</span></li>
            ))}
          </ul>
        </details>
      )}
      {partes.map((parte, i) =>
        parte.tipo === "cliente" ? (
          <MensagemCliente key={i} texto={parte.texto} pronta={parte.completa && troca.estado === "pronta"} />
        ) : (
          <section key={i} className="nota">
            <strong>Interno, não enviar</strong>
            {separarNota(parte.texto).map((bloco, j) => (
              <div key={j}>
                {bloco.titulo && <h3>{bloco.titulo}</h3>}
                <p className="texto">{bloco.texto}</p>
              </div>
            ))}
          </section>
        ),
      )}
      {troca.estado === "gerando" && (
        <div className="status">
          <span className="pulso" aria-hidden="true" />
          <span role="status">Analisando…</span>
          {/* Fora do role="status", para o leitor de tela não anunciar cada consulta. */}
          {ultimo && <span className="etapa">{ultimo.metodo} {ultimo.caminho}</span>}
        </div>
      )}
      {troca.estado === "pronta" && troca.modelo && <p className="suave">Respondido por {troca.modelo}</p>}
      {troca.estado !== "gerando" && troca.custo && <CustoDaResposta custo={troca.custo} />}
      {troca.aviso && <p className="suave">{troca.aviso}</p>}
      {troca.erro && <p className="erro" role="alert">{troca.erro}</p>}
    </article>
  );
});
