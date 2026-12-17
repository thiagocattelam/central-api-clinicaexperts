# Central da API Clínica Experts

@AGENTS.md

## Contexto
Chat interno para o suporte do Clínica Experts (sistema de gestão para clínicas).
A pessoa cola a dúvida de um cliente sobre a API ou os webhooks, e a IA devolve
a mensagem pronta para o WhatsApp, com notas internas separadas.

## Regras de negócio
- A IA só afirma o que está confirmado. O resto vira "estou verificando com o time
  técnico" para o cliente e uma nota para a equipe.
- Planos, custos, painel, CRM, CliniChat e Anna IA: só vale o que estiver em
  "Confirmado" em regras-de-negocio.md. O que estiver em "Pendente" não é afirmado.
  Endpoints e webhooks do CRM também valem pela documentação.
- Se a documentação não menciona algo, isso não prova que não existe.
- Em caso de divergência: teste na API > base técnica > descobertas > documentação.
- A IA testa na API só com a chave da clínica de testes. PUT e PATCH só em registro criado por
  ela na mesma conversa, com trava no código. Só dados fictícios; em DELETE, só o que ela
  criou, salvo pedido do suporte.
- A IA deve testar antes de deixar pendência para o time técnico e guardar o que confirmou na
  tabela descobertas. O código só aceita descoberta de teste feito na mesma conversa.
- Não expor chaves nem dados de pacientes.

## Técnico
- Next.js 16 (App Router), TypeScript e @anthropic-ai/sdk.
- Fluxo: pergunta -> Claude -> consultar_documentacao e, se preciso, testar_api -> resposta em streaming.
- O texto do cliente vem entre <mensagem_cliente></mensagem_cliente>, em um quadro
  com botão Copiar.
- testar_api só acessa https://api.clinicaexperts.com.br/api/v1, com bloqueio no código.
- Modelos: Haiku 5.5, com fallback só para Sonnet 5.5, feito em lib/claude.ts (recusa, resposta cortada ou vazia,
  limite de uso e indisponibilidade). Sem Opus, pelo custo. Não detecta resposta errada.
- Custo: lib/custo.ts soma os tokens de todas as chamadas da pergunta e aplica a tabela de preços, que fica no código.
  Ao trocar de modelo ou se o preço mudar, atualize PRECOS.
- consultar_documentacao lê na hora só https://clinicaexperts.readme.io/reference/ (índice em
  llms.txt), com bloqueio no código. Endpoints não são copiados para conhecimento/.
- Banco: Postgres, com Prisma 7 (lib/db.ts) e migrations do node-pg-migrate, só de UP. Schema só muda por migration
  (veja AGENTS.md). Prisma 8 ainda é pré-lançamento: não atualizar por engano, a tag latest aponta para ele.
- Postgres local: Docker, em infra/compose.yaml, porta 5434, versão 18 como o padrão do Neon.
- Nomes de pastas, scripts e arquivos de convenção em inglês (components, tests, infra, migrations). Domínio em português.
- O banco fica em UTC (por migration): o Prisma erra as horas em outro fuso.
- Tabela descobertas: memória da IA, lida a cada pergunta e editável pelo Prisma Studio.
- conhecimento/: system-prompt.md, base-tecnica.md e regras-de-negocio.md, lidos a
  cada pergunta.
- Histórico na tabela conversas, gravado a cada resposta concluída e visível para toda a equipe. Nada fica em memória:
  várias instâncias podem rodar. A trava de conversa ocupada é a coluna ocupada_ate, com prazo de 15 minutos.
- dados/: arquivos antigos, fora do Git. O app não usa mais; ficam só como cópia de segurança.
- Variáveis (.env.local): DATABASE_URL, ANTHROPIC_API_KEY, CLINICA_EXPERTS_API_KEY e
  SENHA_ACESSO (obrigatória em produção).

## Pendente
- Subir o MVP na Vercel com o banco no Neon. Conferir o limite de duração: uma resposta pode ter dezenas de testes.
- Trocar a CLINICA_EXPERTS_API_KEY ao ir para produção. A nova também precisa ser de uma
  clínica de testes, porque a IA cria e exclui dados.
- Obter a chave do Claude e testar com perguntas reais.
- Preencher as regras de negócio com o dev.
