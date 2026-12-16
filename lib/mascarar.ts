// Oculta dados pessoais nas respostas da API antes de enviá-las à IA.
// É uma proteção por heurística: não substitui usar apenas a base de testes.
const OCULTO = "[oculto]";

const CAMPO_PESSOAL =
  /cpf|cnpj|(^|_)rg($|_)|e_?mail|phone|telefone|celular|whatsapp|birth|nascimento|address|endereco|street|(^|_)rua($|_)|zip_?code|(^|_)cep($|_)|password|senha|token|secret|api_?key|document|prontuario|medical_record|anamnes|diagnos|(^|_)mother|(^|_)father|(^|_)mae($|_)|(^|_)pai($|_)/;
const CAMPO_NOME = /(^|_)(name|nome)($|_)|fullname|sobrenome/;
const PESSOA = /patient|paciente|client|customer|lead|person|pessoa|contact|contato|responsavel|guardian/;

const normalizar = (campo: string) =>
  campo
    .replace(/([a-z\d])([A-Z])/g, "$1_$2")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

export function mascararTexto(texto: string): string {
  return texto
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, OCULTO)
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, OCULTO)
    .replace(/(?:\+?55\s?)?\(\d{2}\)\s?9?\d{4}[-\s]?\d{4}\b/g, OCULTO)
    .replace(/(?<![\w-])(?:\+?55)?\d{10,11}(?![\w-])/g, OCULTO);
}

/** Mantém a estrutura (campos, tipos de lista, null) e oculta só os valores. */
export function mascarar(valor: unknown, contexto = ""): unknown {
  if (typeof valor === "string") return mascararTexto(valor);
  if (Array.isArray(valor)) return valor.map((item) => mascarar(item, contexto));
  if (valor === null || typeof valor !== "object") return valor;

  const campos = Object.entries(valor).map(([campo, v]) => [campo, normalizar(campo), v] as const);
  const ehPessoa = PESSOA.test(contexto) || campos.some(([, c]) => CAMPO_PESSOAL.test(c));
  return Object.fromEntries(
    campos.map(([campo, c, v]) => {
      const simples = typeof v === "string" || typeof v === "number";
      const nomePessoal = CAMPO_NOME.test(c) && (ehPessoa || PESSOA.test(c));
      if (simples && (CAMPO_PESSOAL.test(c) || nomePessoal)) return [campo, OCULTO];
      return [campo, mascarar(v, typeof v === "object" && PESSOA.test(c) ? c : contexto && c === "data" ? contexto : CAMPO_PESSOAL.test(c) ? "person" : "")];
    }),
  );
}
