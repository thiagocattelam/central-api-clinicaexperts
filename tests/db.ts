// Cria um banco temporário no Postgres de infra/compose.yaml, com todas as migrations, e o apaga no fim.
import path from "node:path";
import { after, before } from "node:test";
import { runner } from "node-pg-migrate";
import pg from "pg";
import { db } from "../lib/db.ts";

// Não usa DATABASE_URL, para um teste nunca tocar nos dados de verdade.
const SERVIDOR = process.env.DATABASE_URL_TESTE || "postgresql://postgres:postgres@localhost:5434/postgres";

async function noServidor(sql: string) {
  const cliente = new pg.Client({ connectionString: SERVIDOR });
  await cliente.connect();
  await cliente.query(sql).finally(() => cliente.end());
}

export function usarBancoDeTeste() {
  const nome = `central_api_teste_${process.pid}`;
  const url = new URL(SERVIDOR);
  url.pathname = `/${nome}`;
  before(async () => {
    await noServidor(`create database ${nome} encoding 'UTF8' template template0`);
    process.env.DATABASE_URL = url.href;
    await runner({
      databaseUrl: url.href, dir: path.join(import.meta.dirname, "..", "infra", "migrations"),
      direction: "up", migrationsTable: "pgmigrations", log: () => {},
    });
  });
  after(async () => {
    await db().$disconnect();
    await noServidor(`drop database ${nome} with (force)`);
  });
}
