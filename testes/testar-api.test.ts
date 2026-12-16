import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { montarUrl, testarApi, type Requisicao } from "../lib/testar-api.ts";

const fetchOriginal = globalThis.fetch;
beforeEach(() => { process.env.CLINICA_EXPERTS_API_KEY = "chave-secreta"; });
afterEach(() => { globalThis.fetch = fetchOriginal; });

test("aceita caminhos dentro da base", () => {
  assert.equal(montarUrl("/itens?page=1").href, "https://api.clinicaexperts.com.br/api/v1/itens?page=1");
});

test("bloqueia tudo que sai da base, sem chamar a rede", async () => {
  globalThis.fetch = () => assert.fail("não deveria chamar a rede");
  const ruins = [
    "", "itens", "//evil.com/x", "https://evil.com", "@evil.com", ".evil.com/x", "/../v2/x", "/a/../../x", "/a/..",
    "/%2e%2e/x", "/%2E./x", "/a%2f..%2fx", "/%252e%252e/x", "/..\\x", "/\\evil.com", "/a b", "/a\n/../x", "/a#b",
  ];
  for (const caminho of ruins) {
    const r = await testarApi({ metodo: "GET", caminho });
    assert.equal(r.ok, false, caminho);
    assert.match(r.conteudo, /^Bloqueado/, caminho);
  }
});

test("faz GET, não segue redirecionamento e oculta a chave", async () => {
  let opcoes: RequestInit | undefined;
  globalThis.fetch = async (_url, o) => {
    opcoes = o;
    return Response.json({ eco: "chave-secreta", paciente: { nome: "Maria", id: 7 } });
  };
  const r = await testarApi({ metodo: "GET", caminho: "/itens" });
  assert.equal(opcoes?.method, "GET");
  assert.equal(opcoes?.redirect, "manual");
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.conteudo, /chave-secreta|Maria/);
  assert.match(r.conteudo, /"id": 7/);
});

test("sem chave não chama a API", async () => {
  delete process.env.CLINICA_EXPERTS_API_KEY;
  globalThis.fetch = () => assert.fail("não deveria chamar a rede");
  assert.match((await testarApi({ metodo: "GET", caminho: "/itens" })).conteudo, /não configurada/);
});

test("envia POST com corpo e DELETE sem corpo", async () => {
  const chamadas: RequestInit[] = [];
  globalThis.fetch = async (_url, o) => {
    chamadas.push(o!);
    return new Response(null, { status: 204 });
  };
  await testarApi({ metodo: "POST", caminho: "/itens", corpo: '{"a":1}' });
  const r = await testarApi({ metodo: "DELETE", caminho: "/itens/7", corpo: null });
  assert.equal(r.status, 204);
  assert.match(r.conteudo, /^DELETE /);
  assert.deepEqual(chamadas.map((c) => [c.method, c.body]), [["POST", '{"a":1}'], ["DELETE", undefined]]);
  assert.equal(new Headers(chamadas[0].headers).get("content-type"), "application/json");
});

test("bloqueia outros métodos e corpo inválido, sem chamar a rede", async () => {
  globalThis.fetch = () => assert.fail("não deveria chamar a rede");
  const ruins = [
    { metodo: "PUT", caminho: "/itens/7", corpo: "{}" },
    { metodo: "PATCH", caminho: "/itens/7" },
    { metodo: "delete", caminho: "/itens/7" },
    { metodo: "POST", caminho: "/itens", corpo: "{a:1" },
    { metodo: "DELETE", caminho: "/itens/7", corpo: "{}" },
  ];
  for (const r of ruins) assert.match((await testarApi(r as Requisicao)).conteudo, /^Bloqueado/, r.metodo);
});

test("POST sem resposta avisa que pode ter sido feito", async () => {
  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  assert.match((await testarApi({ metodo: "POST", caminho: "/itens", corpo: "{}" })).conteudo, /pode ter sido feita/);
});
