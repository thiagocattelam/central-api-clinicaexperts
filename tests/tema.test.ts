import assert from "node:assert/strict";
import { test } from "node:test";
import { lerTema } from "../lib/tema.ts";

test("tema: aceita só os valores conhecidos e, no resto, segue o sistema", () => {
  assert.equal(lerTema("claro"), "claro");
  assert.equal(lerTema("escuro"), "escuro");
  for (const valor of [undefined, "", "sistema", "dark"]) assert.equal(lerTema(valor), "sistema");
});
