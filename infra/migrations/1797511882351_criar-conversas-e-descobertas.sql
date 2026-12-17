-- Histórico de conversas e descobertas da IA, que ficavam em arquivos na pasta dados/.

-- json, e não jsonb: o jsonb reordena as chaves, e as mensagens voltam ao Claude como foram gravadas.
create table conversas (
  id        uuid primary key,
  titulo    text not null,
  mensagens json not null,
  trocas    json not null,
  registro  json,                -- falta nas conversas antigas
  usada_em  timestamptz not null
);
create index conversas_usada_em on conversas (usada_em desc);

-- Uma linha por descoberta: "- D<id> (<data>, <metodo> <caminho> → <status>): <texto>"
create table descobertas (
  id      integer primary key check (id > 0),
  data    date not null,
  metodo  text not null,
  caminho text not null,
  status  smallint not null,
  texto   text not null unique
);
