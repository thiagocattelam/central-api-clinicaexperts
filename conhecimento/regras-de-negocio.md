# Regras de negócio

Só o que está em "Confirmado" pode ser dito ao cliente. Ao confirmar um item com o dev,
mova-o para "Confirmado" com a data e quem confirmou.

## Confirmado

Itens confirmados em 16/12/2026 por Thiago:

- Planos: a API e os webhooks estão disponíveis em todos os planos, exceto o BASIC.
- Custos: atualmente, a API e os webhooks não têm custo.
- Liberação: a funcionalidade vem desativada por padrão. Quem ativa é a equipe de suporte.
- Chave da API: gerada em Configurações > Integrações > + Nova chave de integração.
- Permissões da chave: definidas na criação da chave. Há três tipos: total, leitura ou restrita. Na restrita, as
  permissões são personalizadas por endpoint.
- Uma chave por base: cada base do sistema precisa da sua própria chave de API. Quem tem duas empresas, cada uma
  com a sua base, gera uma chave em cada base.
- Webhooks: configurados na mesma tela (Configurações > Integrações), em + Novo webhook.
- Reenvio de webhook: atualmente, não existe política de reenvio.
- CliniChat: não está disponível pela API.
- Anna IA: não está disponível pela API.
- CRM: está disponível pela API. Os endpoints e o webhook estão na documentação oficial.

Formato de data de `opportunity_created_from` e `opportunity_created_to`, em `GET /crm/conversions` e
`GET /crm/conversion-metrics`, por teste na clínica de testes em 16/12/2026:

- Data, hora e fuso numérico, como `2026-01-31T00:00:00-03:00`.
- Retornam 422: só a data (`2026-01-31`), final `Z`, sem fuso e o formato brasileiro (`31/01/2026`).

## Pendente

Nenhum item pendente no momento.
