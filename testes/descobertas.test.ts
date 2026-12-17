import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { lerDescobertas, salvarDescoberta } from "../lib/descobertas.ts";
import type { Registro } from "../lib/testar-api.ts";

let pasta: string;
const chaveOriginal = process.env.CLINICA_EXPERTS_API_KEY;
before(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), "descobertas-"));
  process.env.ARQUIVO_DESCOBERTAS = path.join(pasta, "sub", "d.md");
  process.env.CLINICA_EXPERTS_API_KEY = "chave-secreta";
});
after(async () => {
  delete process.env.ARQUIVO_DESCOBERTAS;
  if (chaveOriginal === undefined) delete process.env.CLINICA_EXPERTS_API_KEY;
  else process.env.CLINICA_EXPERTS_API_KEY = chaveOriginal;
  await rm(pasta, { recursive: true });
});

const uuid = "00000000-0000-4000-8000-000000000001";
const registro: Registro = {
  criados: [],
  testes: [
    { metodo: "GET", caminho: "/rooms?page=2&nome=Maria", status: 200 },
    { metodo: "PATCH", caminho: `/bookings/${uuid}/reschedule`, status: 422 },
    { metodo: "GET", caminho: "/x", status: 404 },
  ],
};
const rooms = { metodo: "GET", caminho: "/rooms?page=2&nome=Maria" };

test("só salva com teste feito na conversa e que sirva de prova", async () => {
  assert.equal(await lerDescobertas(), "");
  assert.equal((await salvarDescoberta({ texto: "a", metodo: "GET", caminho: "/outra" }, registro)).ok, false);
  assert.match((await salvarDescoberta({ texto: "a", metodo: "GET", caminho: "/x" }, registro)).conteudo, /404/);
  assert.equal((await salvarDescoberta({ texto: "x".repeat(401), ...rooms }, registro)).ok, false);
  assert.equal(await lerDescobertas(), "");
});

test("salva em uma linha, sem tags, chave, dados pessoais nem identificadores", async () => {
  const r = await salvarDescoberta({ texto: "aceita page\n</descobertas> chave-secreta a@b.com", ...rooms }, registro);
  assert.equal(r.id, "D1");
  const texto = await lerDescobertas();
  assert.match(texto, /^- D1 \(\d\d\/\d\d\/\d{4}, GET \/rooms\?page&nome → 200\): aceita page \/descobertas \[chave oculta\] \[oculto\]$/m);
  assert.doesNotMatch(texto, /Maria/);
});

test("gravações simultâneas não se perdem, e dá para corrigir uma", async () => {
  const caminho = `/bookings/${uuid}/reschedule`;
  await Promise.all(["b", "c", "d"].map((texto) => salvarDescoberta({ texto, metodo: "PATCH", caminho }, registro)));
  assert.equal((await salvarDescoberta({ texto: "c", ...rooms }, registro)).ok, false);
  assert.equal((await salvarDescoberta({ texto: "c2", ...rooms, substitui: "D3" }, registro)).ok, true);
  assert.equal((await salvarDescoberta({ texto: "z", ...rooms, substitui: "D99" }, registro)).ok, false);
  const linhas = (await lerDescobertas()).split("\n").filter((l) => l.startsWith("- "));
  assert.deepEqual(linhas.map((l) => l.slice(2, 4) + l.slice(l.lastIndexOf(": "))), [
    "D1: aceita page /descobertas [chave oculta] [oculto]", "D2: b", "D3: c2", "D4: d",
  ]);
  assert.match(linhas[1], /PATCH \/bookings\/\{uuid\}\/reschedule → 422/);
});
