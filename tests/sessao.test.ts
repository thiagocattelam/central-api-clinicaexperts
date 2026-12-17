import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { acessoPermitido, criarSessao, DURACAO_SESSAO_S, senhaCorreta } from "../lib/sessao.ts";

const env = process.env as Record<string, string | undefined>;
beforeEach(() => { env.SENHA_ACESSO = "senha-boa"; env.NODE_ENV = "production"; });

test("sem senha configurada: bloqueia em produção e libera em desenvolvimento", () => {
  delete env.SENHA_ACESSO;
  assert.equal(acessoPermitido(undefined), false);
  assert.equal(senhaCorreta(""), false);
  env.NODE_ENV = "development";
  assert.equal(acessoPermitido(undefined), true);
});

test("sessão válida, adulterada, vencida e com senha trocada", () => {
  const sessao = criarSessao();
  assert.equal(acessoPermitido(sessao), true);
  assert.equal(acessoPermitido("9" + sessao), false);
  assert.equal(acessoPermitido("9999999999999."), false);
  assert.equal(acessoPermitido(sessao, Date.now() + DURACAO_SESSAO_S * 1000 + 1), false);
  env.SENHA_ACESSO = "outra";
  assert.equal(acessoPermitido(sessao), false);
});

test("confere a senha", () => {
  assert.equal(senhaCorreta("senha-boa"), true);
  assert.equal(senhaCorreta("senha-ruim"), false);
});
