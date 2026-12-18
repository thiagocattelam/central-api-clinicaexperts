# Central da API Clínica Experts

Chat interno do suporte do Clínica Experts. A pessoa cola a dúvida de um cliente sobre a API
ou os webhooks e recebe a mensagem pronta para o WhatsApp, com as notas internas separadas.

A IA consulta a documentação oficial na hora e, se preciso, testa a API em uma clínica de testes.
O que não está confirmado vira "estou verificando com o time técnico" para o cliente e uma
pendência nas notas da equipe.

## Rodar

Requer Node.js 24 ou mais novo e Docker.

```bash
npm install
cp .env.example .env.local   # preencha as variáveis
npm run db:up                # sobe o Postgres local, na porta 5434
npm run db:migrate           # cria as tabelas
npm run dev                  # http://localhost:3000
```

| Variável | Para que serve |
|---|---|
| `ANTHROPIC_API_KEY` | Chave da API do Claude. |
| `CLINICA_EXPERTS_API_KEY` | Chave da API do Clínica Experts. **Use só a de uma clínica de testes:** a IA cria, altera e exclui registros com ela. |
| `SENHA_ACESSO` | Senha do chat, a mesma para toda a equipe. Sem ela, o app fica livre em desenvolvimento e bloqueado em produção. |
| `DATABASE_URL` | Postgres com o histórico e as descobertas. O `.env.example` já traz o endereço do banco local. |
| `DATABASE_URL_UNPOOLED` | Só no `.env.production`, para aplicar as migrations no Neon. Veja [Produção](#produção). |
| `DATABASE_URL_TESTE` | Opcional. Servidor Postgres em que os testes criam um banco temporário. O padrão é o de `infra/compose.yaml`. |

## Como funciona

1. A pergunta vai para o Claude com as instruções e regras de `conhecimento/`.
2. A IA usa as ferramentas de que precisar:
   - `consultar_documentacao`: lê o índice e as páginas da
     [documentação oficial](https://clinicaexperts.readme.io/reference/introduction).
   - `testar_api`: faz requisições na clínica de testes. `PUT` e `PATCH` só funcionam em registros criados pela
     própria IA na mesma conversa. `DELETE` não tem essa trava no código, só a orientação nas instruções da IA.
   - `salvar_descoberta`: guarda o que um teste confirmou, para as próximas conversas.
3. A resposta aparece aos poucos. A mensagem do cliente vem em um quadro com botão Copiar.
4. Abaixo da resposta aparecem o modelo que respondeu e o custo da pergunta.
5. A conversa é gravada no histórico, visível para toda a equipe e com busca pelo título. Respostas interrompidas ou
   com erro não são gravadas.

O tema pode ser claro, escuro ou o do sistema, que é o padrão. A escolha fica na barra lateral e vale só para aquele navegador.

A documentação e a API só são acessadas nos endereços permitidos. O bloqueio é feito no código, não nas instruções da IA.

### Modelos

O padrão é o Haiku 5.5. Se ele recusar, cortar a resposta, não devolver texto, atingir o limite de uso ou ficar
indisponível, o Sonnet 5.5 continua do mesmo ponto. Se ele também falhar, aparece um erro.

Isso não detecta uma resposta errada: **revise a mensagem antes de enviar ao cliente.**

Para mudar os modelos ou a ordem, edite `MODELOS` em `lib/claude.ts` e confira se o modelo tem preço em `PRECOS`,
em `lib/custo.ts`.

### Custo

Cada resposta mostra o custo em dólares, o número de chamadas ao Claude e, ao abrir, os tokens usados. O valor soma
todas as chamadas da pergunta, inclusive as do modelo que falhou, e não inclui impostos.

- **"Pelo menos":** aparece quando uma chamada foi interrompida ou o modelo não tem preço cadastrado. O valor real pode ser maior.
- **Preços:** ficam em `PRECOS`, no código, e não se atualizam sozinhos. Confira a
  [tabela oficial](https://platform.claude.com/docs/en/about-claude/pricing) de tempos em tempos.
- **Total:** não há soma por conversa nem por mês. Para o gasto real, veja o Console da Anthropic.

## Atualizar o conhecimento da IA

| Arquivo em `conhecimento/` | Conteúdo |
|---|---|
| `regras-de-negocio.md` | Planos, custos, liberação, painel, CRM, CliniChat e Anna IA. Só o que está em "Confirmado" vai para o cliente. |
| `base-tecnica.md` | O que foi confirmado por teste ou pelo time técnico, e as pendências. |
| `system-prompt.md` | Instruções de comportamento e formato da resposta. |

Esses arquivos são lidos a cada pergunta, sem reiniciar o servidor. Não copie endpoints para eles:
a IA já os consulta na documentação. Nunca inclua chaves nem dados de pacientes.

### Descobertas

A IA testa na API o que a documentação não responde e salva o que confirmou na tabela `descobertas`, com data,
requisição e status. O código só aceita se o teste aconteceu na mesma conversa, mas não sabe se a conclusão está
certa: **revise a lista de vez em quando** (`npx prisma studio`, que abre o banco do `.env.local`) e corrija ou apague o que estiver errado. `conhecimento/` sempre prevalece.

## Estrutura

```
app/           página e rotas (chat, conversas e login)
components/    tela do chat, histórico, resposta e login
lib/           regras do servidor
  claude.ts          modelos, fallback e ferramentas da IA
  custo.ts           preços e custo de cada pergunta
  documentacao.ts    consulta à documentação
  testar-api.ts      testes na API
  descobertas.ts     memória do que a IA testou
  mascarar.ts        oculta dados pessoais nas respostas da API
  conversas.ts       histórico e trava de conversa ocupada
  db.ts              conexão com o Postgres
  conhecimento.ts    junta as instruções, as regras e as descobertas
  resposta.ts        separa a mensagem do cliente das notas internas
  eventos.ts         tipos trocados entre o servidor e a tela
  tema.ts            tema claro, escuro ou do sistema
  sessao.ts          senha e sessão
  acesso.ts          recusa de quem não entrou
conhecimento/  instruções e regras lidas pela IA
tests/         testes automáticos
infra/
  compose.yaml       Postgres local em Docker
  migrations/        migrations em SQL, só de UP
  schema.prisma      gerado a partir do banco
  generated/         cliente do Prisma, gerado no npm install (fora do Git)
  import-data.ts     carga inicial dos arquivos antigos de dados/
prisma.config.ts   configuração do Prisma
dados/         arquivos antigos, que o app não usa mais (fora do Git)
```

## Verificar

```bash
npm test
npm run typecheck
```

Os testes não usam as chaves nem acessam a internet. Eles criam um banco temporário no Postgres local (`npm run db:up`) e o apagam no fim.

## Banco de dados

| Comando | O que faz |
|---|---|
| `npm run db:up` | Sobe o Postgres local em Docker. |
| `npm run db:new nome` | Cria uma migration em `infra/migrations/`. |
| `npm run db:migrate` | Aplica as migrations pendentes. |
| `npm run db:migrate:production` | Aplica as migrations no Neon, com a `DATABASE_URL_UNPOOLED` do `.env.production`. |
| `npm run db:pull` | Atualiza o `schema.prisma` e o cliente a partir do banco. |
| `npm run db:import` | Carga inicial: copia os arquivos antigos de `dados/` e confere byte a byte. Não use depois que o app passar a gravar no banco. |

O schema só muda por migration, e elas são só de UP. As regras estão em [`AGENTS.md`](AGENTS.md).

## Produção

O app está publicado na Vercel, no plano Hobby, com o banco no Neon.

### Publicar uma versão

1. Se ela depender de migrations novas, rode antes `npm run db:migrate:production`. O comando usa a `DATABASE_URL_UNPOOLED`
   do `.env.production`, que fica fora do Git: a conexão direta do Neon, sem `-pooler`.
2. Publique na Vercel.
3. Se mudar uma variável na Vercel, publique de novo: ela só vale para as publicações seguintes.

A Vercel precisa ter, no ambiente Production, `ANTHROPIC_API_KEY`, `CLINICA_EXPERTS_API_KEY`, `SENHA_ACESSO` e
`DATABASE_URL` (a conexão do Neon com `-pooler`).

### Cuidados

- **Região:** o banco fica em `us-east-2` (Ohio). Em Function Regions, nas configurações do projeto na Vercel, use `cle1`,
  que é a mesma região. O padrão, `iad1`, deixa cada consulta ao banco mais lenta.
- **Duração:** cada resposta pode levar até 300 segundos, o máximo do Hobby (`maxDuration`, em `app/api/chat/route.ts`).
  Se passar disso, a Vercel corta a resposta, que não é gravada, e a conversa pode ficar ocupada por até 15 minutos.
- **Chave do Clínica Experts:** também em produção, precisa ser de uma clínica de testes.
- **Senha:** use uma longa. Ela também assina as sessões, que duram 12 horas; trocá-la desconecta todo mundo.
- **Várias instâncias:** podem rodar juntas, porque as conversas e a trava de conversa ocupada ficam no Postgres. Só o limite de
  tentativas de login (20 erros em 10 minutos) fica na memória e conta separado em cada instância.
- **Cabeçalhos de segurança:** ficam em `next.config.ts`. Eles impedem abrir o app dentro de outro site, mas não limitam
  quais scripts podem rodar.

Ainda não há no projeto backup do histórico.

### Em servidor próprio

```bash
npm run build
npm start -- -H 127.0.0.1
```

- **HTTPS:** deixe o app atrás de um proxy com HTTPS. Sem `-H 127.0.0.1`, ele aceita conexões de toda a rede.
- **Proxy:** limite nele o tamanho das requisições e as tentativas de login por IP, e envie `X-Forwarded-Proto`,
  que torna o cookie de sessão exclusivo de HTTPS.
- **Mudanças no código:** gere o build de novo e reinicie. O projeto não traz imagem Docker do app nem reinício automático.

## Privacidade

- O histórico fica no Postgres, sem criptografia própria e sem prazo para apagar. Ele fica até alguém excluir pela tela.
- O texto colado vai para o Claude e para o histórico como foi escrito. Só as respostas da API têm dados pessoais
  ocultados, e essa proteção pode falhar. Não cole chaves nem dados de pacientes.
- `.env.local`, `.env.production` e `dados/` ficam fora do Git.

As decisões e pendências do projeto estão em [`CLAUDE.md`](CLAUDE.md).
