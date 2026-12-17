import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { buscarConversa, criarConversa, excluirConversa, listarConversas, salvarTroca, tituloDe } from "../lib/conversas.ts";

let pasta: string;
before(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), "conversas-"));
  process.env.PASTA_CONVERSAS = pasta;
});
after(() => rm(pasta, { recursive: true, force: true }));

const esquecer = () => (globalThis as unknown as { __conversas: Map<string, unknown> }).__conversas.clear();

test("salva, lista, reabre do disco e exclui", async () => {
  const c = await criarConversa();
  assert.deepEqual(await listarConversas(), [], "conversa sem resposta não entra no histórico");
  c.mensagens.push({ role: "user", content: "Como pagino?" });
  c.mensagens.push({ role: "assistant", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: "Use page." }] });
  await salvarTroca(c, { pergunta: "Como pagino?", texto: "Use page.", testes: [] });
  assert.equal((await stat(path.join(pasta, `${c.id}.json`))).mode & 0o777, 0o600);

  esquecer(); // simula o reinício do servidor
  const reaberta = await buscarConversa(c.id);
  assert.equal(reaberta?.trocas[0].texto, "Use page.");
  assert.deepEqual(reaberta?.mensagens, [
    { role: "user", content: "Como pagino?" },
    { role: "assistant", content: [{ type: "text", text: "Use page." }] }, // sem o raciocínio, preso às instruções antigas
  ]);
  assert.match(reaberta!.sistema, /<base_tecnica>/);
  assert.deepEqual((await listarConversas()).map((r) => r.titulo), ["Como pagino?"]);

  await excluirConversa(c.id);
  assert.equal(await buscarConversa(c.id), undefined);
  assert.deepEqual(await readdir(pasta), []);
});

test("não usa id fora do formato como caminho e ignora arquivo corrompido", async () => {
  await writeFile(path.join(pasta, "segredo.json"), "{}");
  for (const id of ["segredo", "../segredo", "", "a/b"]) {
    assert.equal(await buscarConversa(id), undefined);
    await excluirConversa(id);
  }
  assert.ok((await readdir(pasta)).includes("segredo.json"));
  await writeFile(path.join(pasta, "00000000-0000-4000-8000-000000000000.json"), "{quebrado");
  assert.deepEqual(await listarConversas(), []);
});

test("título em uma linha e com limite", () => {
  assert.equal(tituloDe(" Oi,\n\ncomo  vai? "), "Oi, como vai?");
  assert.equal(tituloDe("a".repeat(200)).length, 70);
});

test("título ignora só o número de lista sozinho na primeira linha", () => {
  assert.equal(tituloDe("1\nOi! Tenho duas clínicas"), "Oi! Tenho duas clínicas");
  assert.equal(tituloDe("2.\r\n\r\nComo pagino?"), "Como pagino?");
  assert.equal(tituloDe("2 clínicas usam a mesma chave?"), "2 clínicas usam a mesma chave?");
  assert.equal(tituloDe("429\nO que é esse erro?"), "429 O que é esse erro?");
  assert.equal(tituloDe("1"), "1");
});
