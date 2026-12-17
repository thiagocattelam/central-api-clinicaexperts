import type { TrocaSalva } from "./eventos.ts";

const ABRE = "<mensagem_cliente>";
const FECHA = "</mensagem_cliente>";

export type Parte = { tipo: "nota" | "cliente"; texto: string; completa: boolean };

/** Remove do fim um pedaço de tag que ainda está chegando pelo streaming. */
function semTagParcial(texto: string, tag: string): string {
  for (let n = Math.min(tag.length - 1, texto.length); n > 0; n--) {
    if (texto.endsWith(tag.slice(0, n))) return texto.slice(0, -n);
  }
  return texto;
}

/** Separa a mensagem do cliente das notas internas, mesmo com o texto incompleto. */
export function separarResposta(texto: string): Parte[] {
  const partes: Parte[] = [];
  const incluir = (tipo: Parte["tipo"], trecho: string, completa: boolean) => {
    if (trecho.trim()) partes.push({ tipo, texto: trecho.trim(), completa });
  };
  let resto = texto;
  while (resto) {
    const inicio = resto.indexOf(ABRE);
    if (inicio < 0) {
      incluir("nota", semTagParcial(resto, ABRE), false);
      break;
    }
    incluir("nota", resto.slice(0, inicio), true);
    resto = resto.slice(inicio + ABRE.length);
    const fim = resto.indexOf(FECHA);
    if (fim < 0) {
      incluir("cliente", semTagParcial(resto, FECHA), false);
      break;
    }
    incluir("cliente", resto.slice(0, fim), true);
    resto = resto.slice(fim + FECHA.length);
  }
  return partes;
}

/** Resume em uma linha o que a IA consultou, para a lista completa ficar recolhida. */
export function resumirTestes(testes: TrocaSalva["testes"]): string {
  let paginas = 0, api = 0, salvas = 0, recusadas = 0, semResposta = 0;
  for (const { metodo, resultado } of testes) {
    if (metodo === "Descoberta") {
      if (resultado.startsWith("salva:")) salvas++;
      else recusadas++;
      continue;
    }
    if (metodo === "Documentação") paginas++;
    else api++;
    // Sem status HTTP, a consulta foi bloqueada ou não teve resposta. Um 404 ou 422 é um resultado.
    if (!resultado.startsWith("HTTP ")) semResposta++;
  }
  const contar = (n: number, um: string, varios: string) => (n ? [`${n} ${n === 1 ? um : varios}`] : []);
  return [
    ...contar(paginas, "consulta à documentação", "consultas à documentação"),
    ...contar(api, "teste na API", "testes na API"),
    ...contar(salvas, "descoberta salva", "descobertas salvas"),
    ...contar(recusadas, "descoberta não salva", "descobertas não salvas"),
    ...contar(semResposta, "sem resposta", "sem resposta"),
  ].join(" · ");
}

const TITULO_DA_NOTA = /^[ \t]*[#*]*[ \t]*(Fontes|Pendências|Testes e descobertas)[ \t]*:?[ \t]*\**:?[ \t]*$/m;

// O modelo às vezes escreve "- Nenhuma." em vez de omitir o tópico, mesmo instruído a não fazer isso.
const TOPICO_VAZIO = /^(-\s*)?(nenhuma?( pendência)?\.?)?$/i;

/** Divide a nota pelos títulos definidos no system-prompt.md, sem os tópicos vazios. Sem títulos, devolve um bloco só, sem título. */
export function separarNota(texto: string): { titulo?: string; texto: string }[] {
  // Com um grupo na expressão, o split intercala os títulos: [antes, título, texto, título, texto...]
  const [antes, ...resto] = texto.split(new RegExp(TITULO_DA_NOTA, "gm"));
  const blocos: { titulo?: string; texto: string }[] = antes.trim() ? [{ texto: antes.trim() }] : [];
  for (let i = 0; i < resto.length; i += 2) {
    const conteudo = resto[i + 1].trim();
    if (!TOPICO_VAZIO.test(conteudo)) blocos.push({ titulo: resto[i], texto: conteudo });
  }
  return blocos;
}
