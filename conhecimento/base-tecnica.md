# Base técnica da API

Registre aqui somente o que foi confirmado por teste ou pelo time técnico, com data e fonte.
Não coloque chaves nem dados de pacientes.

## Confirmado

- Endereço base da API: https://api.clinicaexperts.com.br/api/v1

Por teste na clínica de testes, em 15/12/2026 (só GET em /rooms e /healthcare-companies):

- Autenticação: cabeçalho `Authorization: Bearer SUA_CHAVE`.
- `GET /rooms` e `GET /healthcare-companies` respondem 200, com a lista em `data` e a paginação em `meta` (`page`, `per_page`, `last_page`, `of`, `sort_column`, `sort_direction`).
- Paginação em `GET /rooms`: `page` escolhe a página e `per_page` o tamanho. `current_page` é ignorado, embora o texto da documentação o cite.
- Datas `created_at` e `updated_at`: em /rooms vêm em UTC (`2026-01-31T12:00:00.000000Z`); em /healthcare-companies, com fuso (`2026-01-31T09:00:00-03:00`).

Definido por Thiago em 16/12/2026, conforme https://clinicaexperts.readme.io/reference/request-limits:

- Limite de requisições: até 120 por minuto (2 por segundo). Acima disso, a API responde 429 (Too Many Requests).
  A página status-of-returns cita 100 por minuto: desconsidere esse número.

## Pendente

Endpoints, parâmetros, campos e eventos de webhook não são listados aqui: a IA consulta a documentação oficial.
Os pontos abaixo não foram confirmados. Não responda ao cliente sobre eles como se fossem fatos, salvo se um teste
ou uma página da documentação confirmar.

- Autenticação: validade da chave.
- Paginação, filtros e ordenação nos endpoints ainda não testados.
- Formato de datas e fuso horário nos demais endpoints e no envio.
- Webhooks: assinatura e tempo limite.
