import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { consultarDocumentacao, resumirPagina } from "../lib/documentacao.ts";

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

test("lê o índice e as páginas, sem enviar chave nem seguir redirecionamento", async () => {
  const chamadas: [string, RequestInit | undefined][] = [];
  globalThis.fetch = async (url, o) => {
    chamadas.push([String(url), o]);
    return new Response("# Conteúdo");
  };
  assert.match((await consultarDocumentacao("llms.txt")).conteudo, /# Conteúdo/);
  assert.equal((await consultarDocumentacao("listrooms")).ok, true);
  assert.deepEqual(chamadas.map(([url]) => url), [
    "https://clinicaexperts.readme.io/reference/llms.txt",
    "https://clinicaexperts.readme.io/reference/listrooms.md",
  ]);
  for (const [, o] of chamadas) {
    assert.equal(o?.headers, undefined);
    assert.equal(o?.redirect, "manual");
  }
});

test("bloqueia o que não é nome de página, sem chamar a rede", async () => {
  globalThis.fetch = () => assert.fail("não deveria chamar a rede");
  for (const p of ["", "../login", "a/b", "https://evil.com", "//evil.com", "%2e%2e", "a?b=1", "a#b", "a b", "listrooms\n", "listrooms.md"]) {
    assert.match((await consultarDocumentacao(p)).conteudo, /^Bloqueado/, p);
  }
});

test("404 e falha de conexão não viram confirmação", async () => {
  globalThis.fetch = async () => new Response("", { status: 404 });
  const r = await consultarDocumentacao("naoexiste");
  assert.equal(r.ok, false);
  assert.match(r.conteudo, /não prova/);
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  assert.match((await consultarDocumentacao("listrooms")).conteudo, /Nada foi confirmado/);
});

test("página de webhook fica só com o próprio evento e o que ele cita", () => {
  const evento = (id: string, ref: string) => ({ post: { operationId: id, schema: { $ref: `#/components/schemas/${ref}` } } });
  const definicao = {
    webhooks: { "room.created": evento("receiveRoomCreatedWebhook", "Room"), "sale.created": evento("receiveSaleCreatedWebhook", "Sale") },
    components: { schemas: { Room: { unidade: { $ref: "#/components/schemas/Unit" } }, Unit: { pai: { $ref: "#/components/schemas/Room" } }, Sale: {} } },
  };
  const texto = "# t\n\n```json\n" + JSON.stringify(definicao) + "\n```\nfim";
  const r = resumirPagina("receiveroomcreatedwebhook", texto);
  const json = JSON.parse(/```json\n([\s\S]*)\n```/.exec(r)![1]);
  assert.deepEqual(Object.keys(json.webhooks), ["room.created"]);
  assert.deepEqual(Object.keys(json.components.schemas).sort(), ["Room", "Unit"]);
  assert.equal(resumirPagina("outra", texto), texto);
});
