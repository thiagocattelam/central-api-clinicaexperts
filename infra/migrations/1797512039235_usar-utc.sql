-- O Prisma ignora o fuso ao ler timestamptz: com o servidor em outro fuso, as horas voltam erradas.
-- Vale para as conexões abertas depois desta migration.
do $$
begin
  execute format('alter database %I set timezone to ''UTC''', current_database());
end
$$;
