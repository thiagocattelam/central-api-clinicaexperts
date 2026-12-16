import assert from "node:assert/strict";
import { test } from "node:test";
import { separarResposta } from "../lib/resposta.ts";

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
