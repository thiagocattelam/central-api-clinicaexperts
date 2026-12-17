-- A trava de "conversa ocupada" e o aviso de que as instruções mudaram ficavam na memória do processo.
-- No banco, valem para várias instâncias do app.

-- Até quando a conversa está presa por uma resposta em andamento. O prazo a solta se o processo cair.
alter table conversas add column ocupada_ate timestamptz;

-- Hash das instruções usadas na última resposta: o raciocínio do Claude só vale com as mesmas.
alter table conversas add column sistema_hash text;
