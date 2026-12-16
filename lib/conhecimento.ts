import { readFile } from "node:fs/promises";
import path from "node:path";

const PASTA = path.join(process.cwd(), "conhecimento");

/** Lido a cada conversa nova: editar os .md não exige reiniciar o servidor. */
export async function carregarConhecimento(): Promise<string> {
  const [instrucoes, base, regras] = await Promise.all(
    ["system-prompt.md", "base-tecnica.md", "regras-de-negocio.md"].map((arquivo) =>
      readFile(path.join(PASTA, arquivo), "utf8"),
    ),
  );
  return (
    `${instrucoes.trim()}\n\n<base_tecnica>\n${base.trim()}\n</base_tecnica>\n\n` +
    `<regras_de_negocio>\n${regras.trim()}\n</regras_de_negocio>`
  );
}
