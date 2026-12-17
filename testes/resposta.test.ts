import assert from "node:assert/strict";
import { test } from "node:test";
import { resumirTestes, separarNota, separarResposta } from "../lib/resposta.ts";

const COMPLETA = "<mensagem_cliente>\nOlá!\n</mensagem_cliente>\n\nFonte: teste.";

test("separa mensagem e nota", () => {
  assert.deepEqual(separarResposta(COMPLETA).map((p) => [p.tipo, p.texto]), [["cliente", "Olá!"], ["nota", "Fonte: teste."]]);
});

test("em qualquer ponto do streaming, não mostra tags nem mistura os textos", () => {
  for (let i = 0; i <= COMPLETA.length; i++) {
    for (const p of separarResposta(COMPLETA.slice(0, i))) {
      assert.doesNotMatch(p.texto, /[<>]|mensagem_cliente/);
      if (p.tipo === "cliente") assert.ok("Olá!".startsWith(p.texto));
    }
  }
});

test("resume as consultas por tipo, sem tratar 404 como falta de resposta", () => {
  const t = (metodo: string, resultado: string) => ({ metodo, caminho: "x", resultado });
  assert.equal(resumirTestes([t("Documentação", "HTTP 200")]), "1 consulta à documentação");
  assert.equal(
    resumirTestes([
      t("Documentação", "HTTP 200"), t("Documentação", "HTTP 404"), t("GET", "HTTP 422"), t("POST", "Bloqueado: x"),
      t("Descoberta", "salva: x"), t("Descoberta", "Não salva: x"),
    ]),
    "2 consultas à documentação · 2 testes na API · 1 descoberta salva · 1 descoberta não salva · 1 sem resposta",
  );
});

test("divide a nota pelos títulos e mantém inteira a nota antiga, sem eles", () => {
  assert.deepEqual(separarNota("Aviso.\n\nFontes\n- Fontes: a\n\n**Pendências:**\n- b"), [
    { texto: "Aviso." }, { titulo: "Fontes", texto: "- Fontes: a" }, { titulo: "Pendências", texto: "- b" },
  ]);
  assert.deepEqual(separarNota("Fontes\n- a\n\nPendências\n- Nenhuma.\n\nTestes e descobertas\n"), [{ titulo: "Fontes", texto: "- a" }]);
  assert.deepEqual(separarNota("Fontes por ponto:\n- 1"), [{ texto: "Fontes por ponto:\n- 1" }]);
});
