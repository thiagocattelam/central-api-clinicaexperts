import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Sem pasta de migrations do Prisma: elas são do node-pg-migrate, em infra/migrations (veja AGENTS.md).
export default defineConfig({
  schema: "infra/schema.prisma",
  datasource: { url: process.env.DATABASE_URL ?? "" }, // o generate roda sem banco
});
