// Custo de cada chamada ao Claude, pelos tokens que a própria API informa.
import type Anthropic from "@anthropic-ai/sdk";
import type { Custo } from "./eventos.ts";

type Mensagem = Pick<Anthropic.Beta.Messages.BetaMessage, "content" | "stop_reason" | "stop_details" | "usage">;
type Preco = { entrada: number; cacheGravado: number; cacheLido: number; saida: number };

// Dólares por milhão de tokens, com cache de 5 minutos. Conferido em 16/12/2026:
// https://platform.claude.com/docs/en/about-claude/pricing
const PRECOS: Record<string, { ate100mil: Preco; acima: Preco }> = {
  "claude-haiku-5-5": {
    ate100mil: { entrada: 0.1, cacheGravado: 0.125, cacheLido: 0.01, saida: 0.5 },
    acima: { entrada: 0.5, cacheGravado: 0.625, cacheLido: 0.05, saida: 2.5 },
  },
  "claude-sonnet-5-5": igual({ entrada: 2, cacheGravado: 2.5, cacheLido: 0.1, saida: 10 }),
};
function igual(preco: Preco) {
  return { ate100mil: preco, acima: preco };
}

// Uma recusa antes de qualquer texto só é cobrada nestas categorias.
const RECUSAS_COBRADAS = ["bio", "frontier_llm", "reasoning_extraction"];

export const SEM_CUSTO: Custo = { usd: 0, chamadas: 0, entrada: 0, cacheGravado: 0, cacheLido: 0, saida: 0, parcial: false };

/** Soma uma chamada ao total. `parcial` indica que o valor real pode ser maior. */
export function somarChamada(total: Custo, modelo: string, { content, stop_reason, stop_details, usage }: Mensagem): Custo {
  const gratis = stop_reason === "refusal" && content.length === 0 && !RECUSAS_COBRADAS.includes(stop_details?.category ?? "");
  const entrada = gratis ? 0 : usage.input_tokens;
  const cacheGravado = gratis ? 0 : (usage.cache_creation_input_tokens ?? 0);
  const cacheLido = gratis ? 0 : (usage.cache_read_input_tokens ?? 0);
  const saida = gratis ? 0 : usage.output_tokens;

  const faixas = PRECOS[modelo];
  const preco = faixas && (entrada + cacheGravado + cacheLido > 100_000 ? faixas.acima : faixas.ate100mil);
  const regiao = usage.inference_geo === "us" ? 1.1 : 1;
  const usd = preco
    ? ((entrada * preco.entrada + cacheGravado * preco.cacheGravado + cacheLido * preco.cacheLido + saida * preco.saida) * regiao) / 1e6
    : 0;
  return {
    usd: total.usd + usd,
    chamadas: total.chamadas + 1,
    entrada: total.entrada + entrada,
    cacheGravado: total.cacheGravado + cacheGravado,
    cacheLido: total.cacheLido + cacheLido,
    saida: total.saida + saida,
    // Sem stop_reason, a chamada foi cortada antes de a API informar a saída final.
    parcial: total.parcial || !preco || stop_reason === null,
  };
}
