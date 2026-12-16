/** Eventos enviados ao navegador, um JSON por linha. */
export type Evento =
  | { tipo: "conversa"; id: string }
  /** Modelo em uso. `texto` substitui o que já apareceu, para descartar a parte de quem falhou. */
  | { tipo: "modelo"; modelo: string; texto: string }
  | { tipo: "texto"; texto: string }
  | { tipo: "teste"; metodo: string; caminho: string; resultado: string }
  | { tipo: "fim"; salva: boolean }
  | { tipo: "erro"; mensagem: string };

/** Uma pergunta respondida, como aparece na tela e no histórico. */
export type TrocaSalva = {
  pergunta: string;
  texto: string;
  /** Quem concluiu a resposta. Falta nas conversas antigas. */
  modelo?: string;
  testes: { metodo: string; caminho: string; resultado: string }[];
};

export type ResumoConversa = { id: string; titulo: string; usadaEm: number };
export type ConversaSalva = ResumoConversa & { trocas: TrocaSalva[] };
