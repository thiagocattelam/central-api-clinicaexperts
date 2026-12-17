<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Banco de dados

Postgres, com Prisma para ler e gravar e node-pg-migrate para o schema.

**Nunca altere o schema sem uma migration, em nenhum banco (local, testes ou Neon).** Isso vale para tabelas, colunas,
índices, restrições, tipos, funções e configurações do banco. É proibido:

- rodar DDL (`create`, `alter`, `drop`) direto no banco, por `psql`, script, código do app ou painel do Neon;
- usar `prisma migrate` ou `prisma db push`;
- mudar tabelas ou colunas em `infra/schema.prisma` à mão: ele é gerado a partir do banco. Só os nomes dos modelos e campos
  (`@map`, `@@map`) são escolhidos à mão;
- editar, renomear ou apagar uma migration que já foi aplicada em algum banco.

**As migrations são só de UP.** Não escreva seção ou arquivo de down nem rode `node-pg-migrate down` ou `redo`.
Para desfazer algo, crie outra migration.

Para mudar o schema:

1. `npm run db:new nome-da-mudanca` cria o arquivo SQL em `infra/migrations/`. Escreva a mudança nele.
2. `npm run db:migrate` aplica no banco de `DATABASE_URL`.
3. `npm run db:pull` atualiza `infra/schema.prisma` e o cliente a partir do banco.
4. `npm test` cria um banco temporário com todas as migrations e testa o app nele.

Commite a migration e o `schema.prisma` juntos. Criar e apagar bancos temporários de teste não conta como mudança de schema.
