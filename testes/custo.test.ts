import assert from "node:assert/strict";
import { test } from "node:test";
import { MODELOS } from "../lib/claude.ts";
import { SEM_CUSTO, somarChamada } from "../lib/custo.ts";

type Mensagem = Parameters<typeof somarChamada>[2];
const mensagem = (usage: object, resto: object = {}) =>
  ({ content: [{ type: "text", text: "x" }], stop_reason: "end_turn", stop_details: null, usage: { input_tokens: 0, output_tokens: 0, ...usage }, ...resto }) as unknown as Mensagem;
const usd = (modelo: string, m: Mensagem) => Number(somarChamada(SEM_CUSTO, modelo, m).usd.toFixed(9));
const [haiku, sonnet] = MODELOS;

test("cobra cada tipo de token pelo seu preço e soma as chamadas", () => {
  const m = mensagem({ input_tokens: 1000, cache_creation_input_tokens: 2000, cache_read_input_tokens: 10_000, output_tokens: 500 });
  assert.equal(usd(haiku, m), 0.0007);
  const total = somarChamada(somarChamada(SEM_CUSTO, haiku, m), sonnet, m);
  assert.equal(Number(total.usd.toFixed(9)), 0.0137);
  assert.deepEqual([total.chamadas, total.entrada, total.cacheLido, total.saida, total.parcial], [2, 2000, 20_000, 1000, false]);
});

test("no Haiku, o cache conta para a faixa acima de 100 mil tokens", () => {
  assert.equal(usd(haiku, mensagem({ cache_read_input_tokens: 100_000 })), 0.001);
  assert.equal(usd(haiku, mensagem({ input_tokens: 1, cache_read_input_tokens: 100_000 })), 0.0050005);
});

test("recusa antes do texto só é cobrada em algumas categorias", () => {
  const recusa = (category: string | null, content: object[] = []) =>
    mensagem({ input_tokens: 1000 }, { content, stop_reason: "refusal", stop_details: { type: "refusal", category } });
  assert.equal(usd(haiku, recusa("cyber")), 0);
  assert.equal(usd(haiku, recusa(null)), 0);
  assert.equal(usd(haiku, recusa("bio")), 0.0001);
  assert.equal(usd(haiku, recusa("cyber", [{ type: "text", text: "x" }])), 0.0001);
});

test("chamada cortada ou modelo sem preço marca o valor como parcial", () => {
  assert.equal(somarChamada(SEM_CUSTO, haiku, mensagem({}, { stop_reason: null })).parcial, true);
  assert.equal(somarChamada(SEM_CUSTO, "outro", mensagem({})).parcial, true);
  for (const m of MODELOS) assert.equal(somarChamada(SEM_CUSTO, m, mensagem({})).parcial, false, m);
});
