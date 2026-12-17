"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { ConversaSalva, Evento, ResumoConversa } from "../lib/eventos.ts";
import type { Tema } from "../lib/tema.ts";
import { Historico } from "./Historico.tsx";
import { Resposta, type Troca } from "./Resposta.tsx";
import { SeletorTema } from "./SeletorTema.tsx";

async function pedir<T>(url: string, opcoes?: RequestInit): Promise<T> {
  const r = await fetch(url, opcoes).catch(() => {
    throw new Error("Falha de conexão. Tente novamente.");
  });
  const dados = await r.json().catch(() => null);
  if (!r.ok) throw new Error(dados?.mensagem ?? "O servidor não respondeu como esperado.");
  return dados as T;
}

/** O endereço guarda a conversa aberta, para recarregar a página sem perdê-la. */
const marcarEndereco = (id?: string) =>
  window.history.replaceState(null, "", id ? `#${id}` : window.location.pathname);

export function Chat({ tema }: { tema: Tema }) {
  const [trocas, setTrocas] = useState<Troca[]>([]);
  const [pergunta, setPergunta] = useState("");
  const [conversas, setConversas] = useState<ResumoConversa[] | null>(null);
  const [conversaId, setConversaId] = useState<string>();
  const [erroLista, setErroLista] = useState("");
  const [erroHistorico, setErroHistorico] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const controle = useRef<AbortController | null>(null);
  const rolagem = useRef<HTMLElement>(null);
  const seguirFim = useRef(true);
  const campo = useRef<HTMLTextAreaElement>(null);
  const botaoMenu = useRef<HTMLButtonElement>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  const gerando = trocas.at(-1)?.estado === "gerando";
  const bloqueado = gerando || carregando;
  const titulo = conversas?.find((c) => c.id === conversaId)?.titulo ?? "Nova conversa";

  const listar = useCallback(async () => {
    try {
      setConversas(await pedir<ResumoConversa[]>("/api/conversas"));
      setErroLista("");
    } catch (erro) {
      setErroLista((erro as Error).message);
    }
  }, []);

  const abrir = useCallback(async (id: string) => {
    setCarregando(true);
    try {
      const c = await pedir<ConversaSalva>(`/api/conversas/${encodeURIComponent(id)}`);
      seguirFim.current = true;
      setTrocas(c.trocas.map((t) => ({ ...t, estado: "pronta" })));
      setConversaId(c.id);
      marcarEndereco(c.id);
      setErroHistorico("");
      setMenuAberto(false);
    } catch (erro) {
      setErroHistorico((erro as Error).message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void listar();
    const id = window.location.hash.slice(1);
    if (id) void abrir(id);
  }, [listar, abrir]);

  // Acompanha a resposta, a menos que a pessoa tenha rolado para cima.
  useEffect(() => {
    if (seguirFim.current) rolagem.current?.scrollTo({ top: rolagem.current.scrollHeight });
  }, [trocas]);

  useEffect(() => {
    if (!menuAberto) return;
    botaoFechar.current?.focus();
    const aoApertar = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setMenuAberto(false);
    // Ao girar o tablet, a gaveta vira coluna fixa e não pode deixar o painel inerte.
    const larga = window.matchMedia("(min-width: 768px)");
    const aoAlargar = () => setMenuAberto(false);
    window.addEventListener("keydown", aoApertar);
    larga.addEventListener("change", aoAlargar);
    return () => {
      window.removeEventListener("keydown", aoApertar);
      larga.removeEventListener("change", aoAlargar);
      botaoMenu.current?.focus(); // só aqui o painel já deixou de estar inerte
    };
  }, [menuAberto]);

  const fecharMenu = () => setMenuAberto(false);

  const atualizar = (mudar: (t: Troca) => Troca) =>
    setTrocas((lista) => lista.map((t, i) => (i === lista.length - 1 ? mudar(t) : t)));

  function tratar(evento: Evento) {
    switch (evento.tipo) {
      case "conversa":
        setConversaId(evento.id);
        break;
      case "modelo":
        atualizar((t) => ({ ...t, modelo: evento.modelo, texto: evento.texto }));
        break;
      case "texto":
        atualizar((t) => ({ ...t, texto: t.texto + evento.texto }));
        break;
      case "teste":
        atualizar((t) => ({ ...t, testes: [...t.testes, evento] }));
        break;
      case "custo":
        atualizar((t) => ({ ...t, custo: evento.custo }));
        break;
      case "fim":
        atualizar((t) => ({
          ...t, estado: "pronta", aviso: evento.salva ? undefined : "Esta resposta não foi salva no histórico.",
        }));
        break;
      case "erro":
        atualizar((t) => ({ ...t, estado: "erro", erro: evento.mensagem }));
        break;
    }
  }

  /** Sem o fim da resposta, a chamada em andamento pode ter sido cobrada sem aparecer aqui. */
  function interromper(mensagem: string) {
    atualizar((t) => ({ ...t, custo: t.custo && { ...t.custo, parcial: true } }));
    tratar({ tipo: "erro", mensagem });
  }

  async function perguntar() {
    const texto = pergunta.trim();
    if (!texto || bloqueado) return;
    setPergunta("");
    seguirFim.current = true;
    setTrocas((lista) => [...lista, { pergunta: texto, texto: "", testes: [], estado: "gerando" }]);
    const abortar = new AbortController();
    controle.current = abortar;
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta: texto, conversaId }),
        signal: abortar.signal,
      });
      if (!r.ok || !r.body) {
        const mensagem = (await r.json().catch(() => null))?.mensagem ?? "O servidor não respondeu como esperado.";
        setPergunta(texto);
        return tratar({ tipo: "erro", mensagem });
      }
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let pendente = "";
      let id: string | undefined;
      let terminou = false;
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        const linhas = (pendente + value).split("\n");
        pendente = linhas.pop() ?? "";
        for (const linha of linhas) {
          const evento = JSON.parse(linha) as Evento;
          if (evento.tipo === "conversa") id = evento.id;
          if (evento.tipo === "fim" && evento.salva) {
            marcarEndereco(id);
            void listar();
          }
          terminou ||= evento.tipo === "fim" || evento.tipo === "erro";
          tratar(evento);
        }
      }
      if (!terminou) interromper("A conexão caiu antes do fim. Tente novamente.");
    } catch {
      interromper(abortar.signal.aborted ? "Interrompida." : "Falha de conexão. Tente novamente.");
    }
  }

  function recarregarLista() {
    setErroLista("");
    void listar();
  }

  function novaConversa() {
    setErroHistorico("");
    setConversaId(undefined);
    setTrocas([]);
    marcarEndereco();
    setMenuAberto(false);
    campo.current?.focus();
  }

  async function excluir(conversa: ResumoConversa): Promise<boolean> {
    setErroHistorico("");
    try {
      await pedir(`/api/conversas/${conversa.id}`, { method: "DELETE" });
      if (conversa.id === conversaId) {
        setConversaId(undefined);
        setTrocas([]);
        marcarEndereco();
      }
      await listar();
      return true;
    } catch (erro) {
      setErroHistorico((erro as Error).message);
      return false;
    }
  }

  function aoEnviar(e: FormEvent) {
    e.preventDefault();
    void perguntar();
  }
  function aoTeclar(e: KeyboardEvent) {
    // No celular, Enter quebra a linha e o envio é pelo botão.
    const toque = window.matchMedia("(pointer: coarse)").matches;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !toque) {
      e.preventDefault();
      void perguntar();
    }
  }
  function aoRolar() {
    const r = rolagem.current;
    if (r) seguirFim.current = r.scrollHeight - r.scrollTop - r.clientHeight < 80;
  }

  return (
    <div className={menuAberto ? "app menu-aberto" : "app"}>
      <aside className="lateral" id="lateral">
        <header>
          <div>
            <h1>Central da API</h1>
            <p className="suave">Suporte Clínica Experts</p>
          </div>
          <button ref={botaoFechar} className="icone so-celular" aria-label="Fechar histórico" onClick={fecharMenu}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>
        <button className="principal nova" onClick={novaConversa} disabled={bloqueado}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Nova conversa
        </button>
        <Historico conversas={conversas} erroLista={erroLista} erro={erroHistorico} atual={conversaId}
          bloqueado={bloqueado} aoAbrir={abrir} aoExcluir={excluir} aoRecarregar={recarregarLista} />
        <SeletorTema inicial={tema} />
      </aside>
      <div className="cortina" onClick={fecharMenu} />

      <div className="painel" inert={menuAberto}>
        <header className="topo so-celular">
          <button ref={botaoMenu} className="icone" aria-label="Abrir histórico" aria-expanded={menuAberto}
            aria-controls="lateral" onClick={() => setMenuAberto(true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <p className="titulo">{titulo}</p>
          <button className="icone" aria-label="Nova conversa" onClick={novaConversa} disabled={bloqueado || trocas.length === 0}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </header>
        <main className="conversa" ref={rolagem} onScroll={aoRolar}>
          {carregando && <p className="suave" role="status">Abrindo conversa…</p>}
          {!carregando && trocas.length === 0 && (
            <div className="vazio">
              <h2>Qual é a dúvida do cliente?</h2>
              <p>Cole a mensagem sobre a API ou os webhooks. A resposta vem pronta para o WhatsApp, com as notas internas separadas.</p>
            </div>
          )}
          {!carregando && trocas.map((t, i) => (
            <div key={i}>
              <p className="pergunta texto">{t.pergunta}</p>
              <Resposta troca={t} />
            </div>
          ))}
        </main>
        <form className="entrada" onSubmit={aoEnviar}>
          <div className="caixa">
            <div className="escrita">
              <textarea ref={campo} aria-label="Dúvida do cliente" placeholder="Cole ou escreva a dúvida do cliente" rows={1}
                maxLength={20000} value={pergunta} onChange={(e) => setPergunta(e.target.value)} onKeyDown={aoTeclar} />
              {gerando ? (
                <button type="button" aria-label="Parar" onClick={() => controle.current?.abort()}>
                  <span className="rotulo">Parar</span>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
                </button>
              ) : (
                <button className="principal" aria-label="Enviar" disabled={!pergunta.trim() || carregando}>
                  <span className="rotulo">Enviar</span>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4M5 11l7-7 7 7" /></svg>
                </button>
              )}
            </div>
            <div className="avisos">
              <span className="importante">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6z" /></svg>
                Não cole chaves nem dados de pacientes
              </span>
              <span>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8M16 3.5a4 4 0 0 1 0 7M19 14.5a6 6 0 0 1 3 5.5v1" /></svg>
                Histórico visível para toda a equipe
              </span>
              <span className="dica">Shift + Enter: nova linha</span>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
