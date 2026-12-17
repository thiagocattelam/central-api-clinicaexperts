// Tema escolhido na tela. Fica em um cookie para o servidor já mandar a página na cor certa, sem piscar.
export const COOKIE_TEMA = "central_tema";

export const TEMAS = ["claro", "escuro", "sistema"] as const;
export type Tema = (typeof TEMAS)[number];

/** Cor da barra do navegador: a mesma de --fundo, em app/globals.css. */
export const COR_DA_BARRA = { claro: "#ffffff", escuro: "#1a2122" };

/** Sem cookie, ou com um valor desconhecido, segue o sistema. */
export const lerTema = (valor: string | undefined): Tema => TEMAS.find((t) => t === valor) ?? "sistema";
