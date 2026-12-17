"use client";

import { useEffect, useState } from "react";
import { COOKIE_TEMA, COR_DA_BARRA, TEMAS, type Tema } from "../lib/tema.ts";

const NOMES: Record<Tema, string> = { claro: "Claro", escuro: "Escuro", sistema: "Sistema" };
const UM_ANO_S = 365 * 24 * 60 * 60;

function guardar(tema: Tema) {
  const duracao = tema === "sistema" ? 0 : UM_ANO_S; // 0 apaga o cookie
  document.cookie = `${COOKIE_TEMA}=${tema}; path=/; max-age=${duracao}; samesite=lax`;
}

function aplicar(tema: Tema) {
  document.documentElement.dataset.tema = tema;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const doSistema = meta.media.includes("dark") ? "escuro" : "claro";
    meta.content = COR_DA_BARRA[tema === "sistema" ? doSistema : tema];
  }
}

export function SeletorTema({ inicial }: { inicial: Tema }) {
  const [tema, setTema] = useState(inicial);

  // O Safari limita a 7 dias um cookie gravado pela página: cada visita renova o prazo.
  useEffect(() => guardar(inicial), [inicial]);

  function escolher(novo: Tema) {
    setTema(novo);
    aplicar(novo);
    guardar(novo);
  }

  return (
    <fieldset className="tema">
      <legend>Tema</legend>
      <div>
        {TEMAS.map((t) => (
          <label key={t}>
            <input type="radio" name="tema" value={t} checked={t === tema} onChange={() => escolher(t)} />
            <span>{NOMES[t]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
