"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ResumoConversa } from "../lib/eventos.ts";

const DIA_MS = 24 * 60 * 60 * 1000;

function periodo(quando: number): string {
  const hoje = new Date().setHours(0, 0, 0, 0);
  if (quando >= hoje) return "Hoje";
  if (quando >= hoje - DIA_MS) return "Ontem";
  if (quando >= hoje - 7 * DIA_MS) return "Últimos 7 dias";
  return "Mais antigas";
}

/** A lista já vem da mais recente para a mais antiga, então um grupo vazio nunca é criado. */
function agrupar(conversas: ResumoConversa[]) {
  const grupos: { nome: string; itens: ResumoConversa[] }[] = [];
  for (const c of conversas) {
    const nome = periodo(c.usadaEm);
    if (grupos.at(-1)?.nome !== nome) grupos.push({ nome, itens: [] });
    grupos.at(-1)!.itens.push(c);
  }
  return grupos;
}

/** Sem acentos nem maiúsculas, para "clinica" achar "Clínica". */
const simplificar = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

type Props = {
  /** `null` enquanto a lista ainda não chegou. */
  conversas: ResumoConversa[] | null;
  /** Falha ao carregar a lista: oferece nova tentativa. */
  erroLista: string;
  /** Falha ao abrir ou excluir uma conversa. */
  erro: string;
  atual: string | undefined;
  bloqueado: boolean;
  aoAbrir: (id: string) => void;
  /** Devolve se a conversa foi excluída. */
  aoExcluir: (conversa: ResumoConversa) => Promise<boolean>;
  aoRecarregar: () => void;
};

export function Historico({ conversas, erroLista, erro, atual, bloqueado, aoAbrir, aoExcluir, aoRecarregar }: Props) {
  const [busca, setBusca] = useState("");
  const [confirmando, setConfirmando] = useState<string>();
  const campoBusca = useRef<HTMLInputElement>(null);
  const termo = simplificar(busca);
  const visiveis = (conversas ?? []).filter((c) => simplificar(c.titulo).includes(termo));

  async function excluir(conversa: ResumoConversa) {
    const excluida = await aoExcluir(conversa);
    setConfirmando(undefined);
    // O item some da tela: sem isto, quem usa teclado perderia o lugar.
    if (excluida) campoBusca.current?.focus();
  }

  return (
    <>
      <div className="busca">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M16 16l5 5" /></svg>
        <input ref={campoBusca} type="search" aria-label="Buscar conversas pelo título" placeholder="Buscar conversas"
          value={busca} onChange={(e) => { setBusca(e.target.value); setConfirmando(undefined); }} />
      </div>

      <nav className="historico" aria-label="Histórico de conversas">
        {erroLista && (
          <div className="falha" role="alert">
            <p>{erroLista}</p>
            <button onClick={aoRecarregar}>Tentar de novo</button>
          </div>
        )}
        {erro && <p className="falha" role="alert">{erro}</p>}
        {!conversas && !erroLista && <p className="status" role="status"><span className="pulso" />Carregando conversas…</p>}
        {conversas?.length === 0 && <p className="suave">Nenhuma conversa ainda. As respondidas aparecem aqui.</p>}
        {!!conversas?.length && visiveis.length === 0 && (
          <p className="suave" role="status">Nenhuma conversa com “{busca.trim()}” no título.</p>
        )}

        {agrupar(visiveis).map((grupo) => (
          <section key={grupo.nome}>
            <h2>{grupo.nome}</h2>
            <ul>
              {grupo.itens.map((c) => (
                <Item key={c.id} conversa={c} ativa={c.id === atual} bloqueado={bloqueado} confirmando={c.id === confirmando}
                  aoAbrir={() => aoAbrir(c.id)} aoPedir={() => setConfirmando(c.id)}
                  aoCancelar={() => setConfirmando(undefined)} aoConfirmar={() => excluir(c)} />
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </>
  );
}

type PropsItem = {
  conversa: ResumoConversa;
  ativa: boolean;
  bloqueado: boolean;
  confirmando: boolean;
  aoAbrir: () => void;
  aoPedir: () => void;
  aoCancelar: () => void;
  aoConfirmar: () => Promise<void>;
};

function Item({ conversa, ativa, bloqueado, confirmando, aoAbrir, aoPedir, aoCancelar, aoConfirmar }: PropsItem) {
  const [excluindo, setExcluindo] = useState(false);
  const lixeira = useRef<HTMLButtonElement>(null);
  const cancelar = useRef<HTMLButtonElement>(null);
  const devolverFoco = useRef(false);

  // O foco vai para a opção segura ao abrir e volta para a lixeira ao cancelar.
  useEffect(() => {
    if (confirmando) cancelar.current?.focus();
    else if (devolverFoco.current) lixeira.current?.focus();
    devolverFoco.current = false;
  }, [confirmando]);

  function desistir() {
    if (excluindo) return;
    devolverFoco.current = true;
    aoCancelar();
  }
  function aoTeclar(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    e.stopPropagation(); // senão, no celular, Esc também fecharia o painel
    desistir();
  }
  async function confirmar() {
    if (excluindo) return;
    setExcluindo(true);
    devolverFoco.current = true; // só conta se falhar, porque aí o item continua na tela
    await aoConfirmar();
    setExcluindo(false);
  }

  if (confirmando) {
    return (
      <li className="confirmar" role="group" aria-label={`Excluir a conversa ${conversa.titulo}?`} onKeyDown={aoTeclar}>
        <p title={conversa.titulo}>{conversa.titulo}</p>
        <div>
          <span>Excluir?</span>
          <button ref={cancelar} onClick={desistir}>Cancelar</button>
          <button className="perigo" disabled={bloqueado} onClick={confirmar}>{excluindo ? "Excluindo…" : "Excluir"}</button>
        </div>
      </li>
    );
  }

  return (
    <li className={ativa ? "atual" : undefined}>
      <button className="abrir" title={conversa.titulo} disabled={bloqueado} aria-current={ativa ? "true" : undefined} onClick={aoAbrir}>
        {conversa.titulo}
      </button>
      <span className="acoes">
        <button ref={lixeira} className="icone" aria-label={`Excluir conversa: ${conversa.titulo}`} disabled={bloqueado} onClick={aoPedir}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>
        </button>
      </span>
    </li>
  );
}
