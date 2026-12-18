import { after } from "next/server";
import { falha, recusarSemAcesso } from "../../../lib/acesso.ts";
import { explicarErro, responder } from "../../../lib/claude.ts";
import { criarConversa, liberarConversa, limparVazias, ocuparConversa, salvarTroca } from "../../../lib/conversas.ts";
import type { Evento, TrocaSalva } from "../../../lib/eventos.ts";

export const runtime = "nodejs";
export const maxDuration = 300; // segundos: o máximo do plano Hobby da Vercel. Precisa ser menor que a trava da conversa.

const MAX_PERGUNTA = 20_000;

export async function POST(req: Request) {
  const recusa = await recusarSemAcesso();
  if (recusa) return recusa;
  const dados = (await req.json().catch(() => null)) as { pergunta?: unknown; conversaId?: unknown } | null;
  const pergunta = typeof dados?.pergunta === "string" ? dados.pergunta.trim() : "";
  if (!pergunta) return falha(400, "Escreva a dúvida do cliente.");
  if (pergunta.length > MAX_PERGUNTA) return falha(400, "Texto longo demais. Envie até 20 mil caracteres.");

  const existente = typeof dados?.conversaId === "string" ? dados.conversaId : undefined;
  const conversa = existente === undefined ? await criarConversa() : await ocuparConversa(existente);
  if (!conversa) return falha(404, "Esta conversa não existe mais. Comece uma nova.");
  if (conversa === "ocupada") return falha(409, "Aguarde a resposta anterior terminar.");

  if (existente === undefined) {
    // Depois da resposta, para a limpeza não atrasar a pergunta.
    after(() => limparVazias().catch((erro: Error) => console.error("[conversas] falha ao limpar:", erro.message)));
  }

  const cancelar = new AbortController();
  req.signal.addEventListener("abort", () => cancelar.abort());
  const codificador = new TextEncoder();
  const liberar = () =>
    liberarConversa(conversa).catch((erro: Error) => console.error("[conversas] falha ao liberar:", erro.message));

  const corpo = new ReadableStream<Uint8Array>({
    async start(saida) {
      const troca: TrocaSalva = { pergunta, texto: "", testes: [] };
      const enviar = (evento: Evento) => {
        if (evento.tipo === "modelo") {
          troca.modelo = evento.modelo;
          troca.texto = evento.texto;
        }
        if (evento.tipo === "texto") troca.texto += evento.texto;
        if (evento.tipo === "custo") troca.custo = evento.custo;
        if (evento.tipo === "teste") {
          const { metodo, caminho, resultado } = evento;
          troca.testes.push({ metodo, caminho, resultado });
        }
        if (!cancelar.signal.aborted) saida.enqueue(codificador.encode(JSON.stringify(evento) + "\n"));
      };
      try {
        enviar({ tipo: "conversa", id: conversa.id });
        await responder(conversa, pergunta, enviar, cancelar.signal);
        const salva = await salvarTroca(conversa, troca).then(
          () => true,
          (erro: Error) => {
            console.error("[conversas] falha ao gravar:", erro.message);
            return false;
          },
        );
        // Solta antes de avisar a tela, para a próxima pergunta não ser recusada.
        if (!salva) await liberar();
        enviar({ tipo: "fim", salva });
      } catch (erro) {
        await liberar();
        if (!cancelar.signal.aborted) {
          // Só nome e mensagem: o objeto completo pode trazer cabeçalhos e a conversa.
          console.error("[chat]", (erro as Error).name, (erro as Error).message);
          enviar({ tipo: "erro", mensagem: explicarErro(erro) });
        }
      } finally {
        if (!cancelar.signal.aborted) saida.close();
      }
    },
    cancel: () => cancelar.abort(),
  });

  return new Response(corpo, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
