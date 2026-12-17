import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { MODELOS, responder } from "../lib/claude.ts";
import type { Conversa } from "../lib/conversas.ts";
import type { Evento } from "../lib/eventos.ts";
import { novoRegistro } from "../lib/testar-api.ts";

const fetchOriginal = globalThis.fetch;
const chaveOriginal = process.env.ANTHROPIC_API_KEY;
const avisoOriginal = console.warn;
beforeEach(() => { process.env.ANTHROPIC_API_KEY = "teste"; console.warn = () => {}; });
afterEach(() => {
  globalThis.fetch = fetchOriginal;
  console.warn = avisoOriginal;
  if (chaveOriginal === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = chaveOriginal;
});

type Bloco = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };

function sse(stop_reason: string, blocos: Bloco[]): Response {
  const eventos: { type: string }[] = [
    { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } } as never,
  ];
  blocos.forEach((b, index) => {
    const texto = b.type === "text";
    eventos.push(
      { type: "content_block_start", index, content_block: texto ? { type: "text", text: "" } : { ...b, input: {} } } as never,
      { type: "content_block_delta", index, delta: texto ? { type: "text_delta", text: b.text } : { type: "input_json_delta", partial_json: JSON.stringify(b.input) } } as never,
      { type: "content_block_stop", index } as never,
    );
  });
  eventos.push({ type: "message_delta", delta: { stop_reason }, usage: { output_tokens: 1 } } as never, { type: "message_stop" });
  return new Response(eventos.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), {
    headers: { "content-type": "text/event-stream" },
  });
}

/** Cada item responde uma chamada ao Claude; o resto da rede é a documentação. */
async function rodar(respostas: (() => Response)[]) {
  const usados: string[] = [];
  let consultas = 0;
  globalThis.fetch = async (url, o) => {
    if (!String(url).includes("anthropic.com")) {
      consultas++;
      return new Response("# Página");
    }
    usados.push(JSON.parse(String(o?.body)).model);
    return respostas.shift()!();
  };
  const conversa = { sistema: "s", mensagens: [], registro: novoRegistro() } as unknown as Conversa;
  let texto = "";
  let modelo = "";
  let chamadas = 0;
  const enviar = (e: Evento) => {
    if (e.tipo === "modelo") ({ modelo, texto } = e);
    if (e.tipo === "texto") texto += e.texto;
    if (e.tipo === "custo") chamadas = e.custo.chamadas;
  };
  const erro = await responder(conversa, "?", enviar, new AbortController().signal).then(() => null, (e: Error) => e);
  return { chamadas, usados, texto, modelo, erro, consultas, mensagens: conversa.mensagens };
}

const ok = (t: string) => () => sse("end_turn", [{ type: "text", text: t }]);
const [haiku, sonnet] = MODELOS;

test("responde com o primeiro modelo quando dá certo", async () => {
  const r = await rodar([ok("certo")]);
  assert.deepEqual([r.usados, r.texto, r.modelo, r.erro], [[haiku], "certo", haiku, null]);
});

test("recusa e corte passam para o próximo, sem deixar texto parcial", async () => {
  for (const motivo of ["refusal", "max_tokens"]) {
    const r = await rodar([() => sse(motivo, [{ type: "text", text: "parcial" }]), ok("certo")]);
    assert.deepEqual([r.usados, r.texto, r.modelo, r.erro], [[haiku, sonnet], "certo", sonnet, null]);
    assert.equal(r.mensagens.length, 2);
    assert.equal(r.chamadas, 2, "a chamada que falhou também entra no custo");
  }
});

test("falha depois de uma ferramenta continua do mesmo ponto, sem repeti-la", async () => {
  const r = await rodar([
    () => sse("tool_use", [{ type: "text", text: "Vou ver." }, { type: "tool_use", id: "t1", name: "consultar_documentacao", input: { pagina: "llms.txt" } }]),
    () => sse("end_turn", []),
    ok("certo"),
  ]);
  assert.deepEqual([r.usados, r.texto, r.consultas, r.erro], [[haiku, haiku, sonnet], "Vou ver.\n\ncerto", 1, null]);
});

test("chamada de ferramenta escrita como texto passa para o próximo", async () => {
  const r = await rodar([
    () => sse("end_turn", [{ type: "text", text: '<invoke name="consultar_documentacao">' }]),
    ok("certo"),
  ]);
  assert.deepEqual([r.usados, r.texto, r.consultas, r.erro], [[haiku, sonnet], "certo", 0, null]);
});

test("chave inválida não tenta outro modelo", async () => {
  const r = await rodar([() => Response.json({ type: "error", error: { type: "authentication_error", message: "x" } }, { status: 401 })]);
  assert.deepEqual(r.usados, [haiku]);
  assert.equal(r.chamadas, 0);
  assert.ok(r.erro);
});

test("se todos falharem, a conversa volta ao estado anterior", async () => {
  const cortar = () => sse("max_tokens", [{ type: "text", text: "x" }]);
  const r = await rodar([cortar, cortar]);
  assert.deepEqual(r.usados, [haiku, sonnet]);
  assert.match(r.erro!.message, /longa demais/);
  assert.equal(r.mensagens.length, 0);
});
