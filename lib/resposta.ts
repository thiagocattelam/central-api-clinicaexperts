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
