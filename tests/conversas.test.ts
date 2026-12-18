import assert from "node:assert/strict";
import { test } from "node:test";
import { db } from "../lib/db.ts";
import {
  criarConversa, excluirConversa, lerConversa, liberarConversa, limparVazias, listarConversas, ocuparConversa, salvarTroca, tituloDe, type Conversa,
} from "../lib/conversas.ts";
import { usarBancoDeTeste } from "./db.ts";

usarBancoDeTeste();

const troca = (pergunta: string) => ({ pergunta, texto: "Use page.", testes: [] });
async function ocupar(id: string): Promise<Conversa> {
  const c = await ocuparConversa(id);
  assert.ok(c && c !== "ocupada");
  return c;
}

test("salva, lista, reabre e exclui", async () => {
  const c = await criarConversa();
  assert.deepEqual(await listarConversas(), [], "conversa sem resposta não entra no histórico");
  c.mensagens.push({ role: "user", content: "Como pagino? 😀 \0" });
  c.mensagens.push({ role: "assistant", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: "Use page." }] });
  await salvarTroca(c, troca("Como pagino? 😀 \0"));
  // Conferida no Postgres: pelo Prisma, o erro de fuso da escrita e o da leitura se anulam.
  const [{ atraso }] = await db().$queryRaw<{ atraso: number }[]>`
    select abs(extract(epoch from now() - usada_em))::int as atraso from conversas where id = ${c.id}::uuid`;
  assert.ok(atraso < 60, "a hora é gravada certa, mesmo com o servidor em outro fuso");
  assert.deepEqual((await lerConversa(c.id))?.trocas, [troca("Como pagino? 😀 \0")]);
  assert.deepEqual((await listarConversas()).map((r) => r.titulo), ["Como pagino? 😀"]);

  const reaberta = await ocupar(c.id);
  assert.equal(JSON.stringify(reaberta.mensagens), JSON.stringify(c.mensagens), "com as mesmas instruções, volta idêntica");
  assert.match(reaberta.sistema, /<base_tecnica>/);
  await liberarConversa(reaberta);

  await db().conversa.update({ where: { id: c.id }, data: { sistemaHash: "outras instruções" } });
  const mudou = await ocupar(c.id);
  assert.deepEqual(mudou.mensagens[1].content, [{ type: "text", text: "Use page." }], "sem o raciocínio, preso às instruções antigas");
  await liberarConversa(mudou);

  assert.equal(await excluirConversa(c.id), true);
  assert.equal(await lerConversa(c.id), undefined);
  assert.equal(await ocuparConversa(c.id), undefined);
});

test("só uma requisição por vez ocupa a conversa, que não pode ser excluída enquanto isso", async () => {
  const c = await criarConversa();
  assert.equal(await ocuparConversa(c.id), "ocupada");
  assert.equal(await excluirConversa(c.id), false);
  c.registro.criados.push("/rooms/7");
  await liberarConversa(c);

  const tentativas = await Promise.all(Array.from({ length: 8 }, () => ocuparConversa(c.id)));
  const [unica, ...resto] = tentativas.filter((t) => t !== "ocupada");
  assert.equal(resto.length, 0);
  assert.deepEqual((unica as Conversa).registro.criados, ["/rooms/7"], "o registro sobrevive a uma resposta com erro");
});

test("trava vencida é retomada, e quem a perdeu não sobrescreve", async () => {
  const velha = await criarConversa();
  velha.ocupadaAte = new Date(Date.now() - 1000);
  await db().conversa.update({ where: { id: velha.id }, data: { ocupadaAte: velha.ocupadaAte } });
  const nova = await ocupar(velha.id);
  await assert.rejects(salvarTroca(velha, troca("velha")), /trava venceu/);
  await liberarConversa(velha);
  assert.equal(await ocuparConversa(velha.id), "ocupada", "quem perdeu a trava também não solta a do outro");
  await salvarTroca(nova, troca("nova"));
  assert.deepEqual((await lerConversa(velha.id))?.trocas.map((t) => t.pergunta), ["nova"]);
});

test("limpa só as antigas que nunca tiveram resposta", async () => {
  const antiga = new Date(Date.now() - 48 * 60 * 60_000);
  const [vazia, respondida] = [await criarConversa(), await criarConversa()];
  await liberarConversa(vazia);
  await salvarTroca(respondida, troca("fica"));
  await db().conversa.updateMany({ where: { id: { in: [vazia.id, respondida.id] } }, data: { usadaEm: antiga } });
  await limparVazias();
  assert.equal(await lerConversa(vazia.id), undefined);
  assert.ok(await lerConversa(respondida.id));
});

test("id fora do formato não chega ao banco", async () => {
  for (const id of ["segredo", "../segredo", "", "a/b"]) {
    assert.equal(await lerConversa(id), undefined);
    assert.equal(await ocuparConversa(id), undefined);
    assert.equal(await excluirConversa(id), true);
  }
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
