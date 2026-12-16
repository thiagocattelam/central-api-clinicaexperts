"use client";

import type { ResumoConversa } from "../lib/eventos.ts";

const DIA_MS = 24 * 60 * 60 * 1000;

function periodo(quando: number): string {
  const hoje = new Date().setHours(0, 0, 0, 0);
  if (quando >= hoje) return "Hoje";
  if (quando >= hoje - DIA_MS) return "Ontem";
  if (quando >= hoje - 7 * DIA_MS) return "Últimos 7 dias";
  return "Mais antigas";
}

function agrupar(conversas: ResumoConversa[]) {
  const grupos: { nome: string; itens: ResumoConversa[] }[] = [];
  for (const c of conversas) {
    const nome = periodo(c.usadaEm);
    if (grupos.at(-1)?.nome !== nome) grupos.push({ nome, itens: [] });
    grupos.at(-1)!.itens.push(c);
  }
  return grupos;
}

type Props = {
  conversas: ResumoConversa[] | null;
  erro: string;
  atual: string | undefined;
  bloqueado: boolean;
  aoAbrir: (id: string) => void;
  aoExcluir: (conversa: ResumoConversa) => void;
};

export function Historico({ conversas, erro, atual, bloqueado, aoAbrir, aoExcluir }: Props) {
  return (
    <nav className="historico" aria-label="Histórico de conversas">
      {erro && <p className="erro" role="alert">{erro}</p>}
      {conversas?.length === 0 && <p className="suave">As conversas respondidas aparecem aqui.</p>}
      {agrupar(conversas ?? []).map((grupo) => (
        <section key={grupo.nome}>
          <h2>{grupo.nome}</h2>
          <ul>
            {grupo.itens.map((c) => (
              <li key={c.id} className={c.id === atual ? "atual" : undefined}>
                <button className="abrir" title={c.titulo} disabled={bloqueado}
                  aria-current={c.id === atual ? "true" : undefined} onClick={() => aoAbrir(c.id)}>
                  {c.titulo}
                </button>
                <button className="icone" aria-label={`Excluir conversa: ${c.titulo}`} disabled={bloqueado} onClick={() => aoExcluir(c)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}
