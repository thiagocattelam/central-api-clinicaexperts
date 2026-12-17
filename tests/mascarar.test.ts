import assert from "node:assert/strict";
import { test } from "node:test";
import { mascarar } from "../lib/mascarar.ts";

test("oculta dados pessoais e mantém a estrutura", () => {
  const entrada = {
    data: [{ id: 1, name: "Ana Souza", birthDate: "1990-01-01", phones: ["(48) 99999-1234"], cpf: null }],
    patient: { data: { id: 2, fullName: "João Lima" } },
    service: { id: 3, name: "Limpeza de pele" },
    obs: "Ligar para ana@exemplo.com, CPF 123.456.789-09",
    total: 1,
  };
  const texto = JSON.stringify(mascarar(entrada));
  for (const dado of ["Ana Souza", "1990", "99999", "João", "ana@", "123.456"]) assert.ok(!texto.includes(dado), dado);
  assert.ok(texto.includes("Limpeza de pele"));
  assert.ok(texto.includes('"cpf":null') && texto.includes('"total":1') && texto.includes('"fullName"'));
});

test("não confunde UUID com telefone", () => {
  const id = "550e8400-e29b-41d4-a716-446655440000";
  assert.deepEqual(mascarar({ id }), { id });
});
