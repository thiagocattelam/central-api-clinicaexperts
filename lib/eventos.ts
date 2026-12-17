/** Eventos enviados ao navegador, um JSON por linha. */
export type Evento =
  | { tipo: "conversa"; id: string }
  /** Modelo em uso. `texto` substitui o que já apareceu, para descartar a parte de quem falhou. */
  | { tipo: "modelo"; modelo: string; texto: string }
  | { tipo: "texto"; texto: string }
  | { tipo: "teste"; metodo: string; caminho: string; resultado: string }
  /** Total da pergunta até aqui, e não só da última chamada. */
  | { tipo: "custo"; custo: Custo }
  | { tipo: "fim"; salva: boolean }
  | { tipo: "erro"; mensagem: string };

/** Gasto com o Claude em uma pergunta: dólares, chamadas e tokens. */
export type Custo = {
  usd: number;
  chamadas: number;
  entrada: number;
  cacheGravado: number;
  cacheLido: number;
  saida: number;
  /** O valor real pode ser maior: alguma chamada foi interrompida ou o modelo não tem preço cadastrado. */
  parcial: boolean;
};

/** Uma pergunta respondida, como aparece na tela e no histórico. */
export type TrocaSalva = {
  pergunta: string;
  texto: string;
  /** Quem concluiu a resposta. Falta nas conversas antigas. */
  modelo?: string;
  /** Falta nas conversas antigas. */
  custo?: Custo;
  testes: { metodo: string; caminho: string; resultado: string }[];
};

export type ResumoConversa = { id: string; titulo: string; usadaEm: number };
export type ConversaSalva = ResumoConversa & { trocas: TrocaSalva[] };
