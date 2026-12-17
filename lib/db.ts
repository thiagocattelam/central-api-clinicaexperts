import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../infra/generated/client.ts";

// No globalThis para o recarregamento de módulos em desenvolvimento não abrir conexões sem parar.
const global = globalThis as typeof globalThis & { __db?: PrismaClient };

/** Conecta só no primeiro uso: o build roda sem banco. */
export function db(): PrismaClient {
  if (global.__db) return global.__db;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL não está configurada.");
  return (global.__db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) }));
}

/** O Postgres não aceita o caractere nulo em texto. */
export const semNulo = (texto: string) => texto.replaceAll("\0", "");
