import Anthropic from "@anthropic-ai/sdk";
import type { Conversa } from "./conversas.ts";
import { SEM_CUSTO, somarChamada } from "./custo.ts";
import { salvarDescoberta } from "./descobertas.ts";
import { consultarDocumentacao, INDICE } from "./documentacao.ts";
import type { Evento } from "./eventos.ts";
import { METODOS, testarApi, type Metodo } from "./testar-api.ts";

type Mensagem = Anthropic.Beta.Messages.BetaMessage;
type Bloco = Anthropic.Beta.Messages.BetaContentBlock;
type ResultadoFerramenta = Anthropic.Beta.Messages.BetaToolResultBlockParam;

// Ordem de tentativa em cada pergunta: se um modelo falhar, o próximo continua do mesmo ponto.
// O fallback é feito aqui porque o do servidor não existe para o Haiku 5.5.
export const MODELOS = ["claude-haiku-5-5", "claude-sonnet-5-5"];
const MAX_RODADAS_DE_FERRAMENTA = 16;

const TESTAR_API: Anthropic.Beta.Messages.BetaTool = {
  name: "testar_api",
  description:
    "Faz uma requisição na API do Clínica Experts, na clínica de testes, e devolve o status HTTP e o corpo. " +
    "Use para confirmar como a API se comporta quando a documentação e a base técnica não respondem ou parecem divergir. " +
    "Tudo menos GET muda dados de verdade nessa clínica. PUT e PATCH só funcionam em registro criado por POST nesta conversa. " +
    "Dados pessoais vêm como [oculto].",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      metodo: { type: "string", enum: [...METODOS] },
      caminho: {
        type: "string",
        description:
          'Caminho depois de /api/v1, começando com "/", com a query string se houver. Formato: "/recurso?parametro=valor".',
      },
      corpo: {
        type: ["string", "null"],
        description: "Corpo de POST, PUT ou PATCH, como texto JSON. Use null em GET e DELETE.",
      },
    },
    required: ["metodo", "caminho", "corpo"],
    additionalProperties: false,
  },
};

const CONSULTAR_DOCUMENTACAO: Anthropic.Beta.Messages.BetaTool = {
  name: "consultar_documentacao",
  description:
    "Lê, na hora, uma página da documentação oficial da API do Clínica Experts. " +
    `Comece por "${INDICE}", o índice com todos os endpoints e webhooks, e depois abra as páginas que a dúvida exige. ` +
    "Páginas de endpoint e de webhook trazem a definição OpenAPI, com caminho, parâmetros e campos.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      pagina: {
        type: "string",
        description:
          `"${INDICE}" para o índice, ou o nome da página como está no índice, sem endereço e sem ".md". Exemplo: "listrooms".`,
      },
    },
    required: ["pagina"],
    additionalProperties: false,
  },
};

const SALVAR_DESCOBERTA: Anthropic.Beta.Messages.BetaTool = {
  name: "salvar_descoberta",
  description:
    "Guarda, para as próximas conversas, algo que um teste desta conversa confirmou sobre a API e que a documentação " +
    "não diz ou diz errado. Só aceita se o teste citado tiver sido feito nesta conversa.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      texto: {
        type: "string",
        description: "O fato, em uma ou duas frases, com o endpoint. Só o que o teste mostrou, sem suposições nem dados de registros.",
      },
      metodo: { type: "string", enum: [...METODOS], description: "Método do teste que confirma o fato." },
      caminho: { type: "string", description: "Caminho desse teste, exatamente como foi enviado a testar_api." },
      substitui: {
        type: ["string", "null"],
        description: 'Código da descoberta que esta corrige, como "D3". Use null para uma nova.',
      },
    },
    required: ["texto", "metodo", "caminho", "substitui"],
    additionalProperties: false,
  },
};

/** Falha com texto próprio para mostrar a quem usa o chat. */
export class ErroVisivel extends Error {}

/** Falhas que outro modelo pode resolver. Chave, permissão e requisição inválida falhariam igual. */
function valeTentarOutro(erro: unknown): boolean {
  if (erro instanceof ErroVisivel) return true;
  return (
    erro instanceof Anthropic.APIError &&
    !(erro instanceof Anthropic.AuthenticationError) &&
    !(erro instanceof Anthropic.PermissionDeniedError) &&
    !(erro instanceof Anthropic.BadRequestError)
  );
}

/** Uma chamada ao modelo. Lança erro se a resposta não puder ser usada. */
async function chamar(
  cliente: Anthropic,
  modelo: string,
  conversa: Conversa,
  podeUsarFerramenta: boolean,
  aoEscrever: (texto: string) => void,
  aoCobrar: (mensagem: Mensagem) => void,
  sinal: AbortSignal,
): Promise<Bloco[]> {
  const stream = cliente.beta.messages.stream(
    {
      model: modelo,
      max_tokens: 16_000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      cache_control: { type: "ephemeral" },
      system: [{ type: "text", text: conversa.sistema, cache_control: { type: "ephemeral" } }],
      tools: [CONSULTAR_DOCUMENTACAO, TESTAR_API, SALVAR_DESCOBERTA],
      tool_choice: { type: podeUsarFerramenta ? "auto" : "none" },
      messages: conversa.mensagens,
    },
    { signal: sinal },
  );
  // Às vezes o modelo escreve a chamada de ferramenta como texto: ela não roda e pode se repetir até o limite.
  let chamadaEscrita = false;
  stream.on("text", (texto, acumulado) => {
    if (chamadaEscrita) return;
    if (/<(invoke|parameter) name=/.test(acumulado)) {
      chamadaEscrita = true;
      stream.abort();
      return;
    }
    aoEscrever(texto);
  });
  // Guarda o que já chegou: uma chamada que falha no meio também é cobrada.
  let recebida: Mensagem | undefined;
  stream.on("streamEvent", (_, mensagem) => (recebida = mensagem));
  const { stop_reason, content } = await stream.finalMessage().catch((erro) => {
    throw chamadaEscrita ? new ErroVisivel("A IA se perdeu ao consultar uma ferramenta. Tente novamente.") : erro;
  }).finally(() => recebida && aoCobrar(recebida));
  if (stop_reason === "refusal") {
    throw new ErroVisivel("A IA recusou esta pergunta. Descarte o texto parcial e tente reformular.");
  }
  if (stop_reason === "max_tokens") {
    throw new ErroVisivel("A resposta ficou longa demais e foi cortada. Tente dividir a pergunta.");
  }
  if (!content.some((b) => b.type === "tool_use" || (b.type === "text" && b.text.trim()))) {
    throw new ErroVisivel("A IA não devolveu nenhum texto. Tente novamente.");
  }
  return content;
}

async function executar(
  { registro }: Conversa,
  bloco: Anthropic.Beta.Messages.BetaToolUseBlock,
  enviar: (e: Evento) => void,
  sinal: AbortSignal,
): Promise<ResultadoFerramenta> {
  const base = { type: "tool_result" as const, tool_use_id: bloco.id };
  const entrada = (bloco.input ?? {}) as Record<string, unknown>;
  if (bloco.name === CONSULTAR_DOCUMENTACAO.name) {
    const { pagina } = entrada;
    if (typeof pagina !== "string") return { ...base, is_error: true, content: "Chamada inválida: informe `pagina`." };
    const r = await consultarDocumentacao(pagina, sinal);
    enviar({ tipo: "teste", metodo: "Documentação", caminho: pagina, resultado: r.status ? `HTTP ${r.status}` : r.conteudo });
    return { ...base, is_error: !r.ok, content: r.conteudo };
  }
  if (bloco.name === SALVAR_DESCOBERTA.name) {
    const { texto, metodo, caminho, substitui } = entrada;
    if (typeof texto !== "string" || typeof metodo !== "string" || typeof caminho !== "string" || (substitui != null && typeof substitui !== "string")) {
      return { ...base, is_error: true, content: "Chamada inválida: informe `texto`, `metodo`, `caminho` e `substitui` (código ou null)." };
    }
    const r = await salvarDescoberta({ texto, metodo, caminho, substitui }, registro).catch((erro: Error) => {
      console.error("[descobertas] falha ao gravar:", erro.message);
      return { ok: false, id: undefined, conteudo: "Não salva: falha ao gravar o arquivo. Siga com a resposta." };
    });
    enviar({ tipo: "teste", metodo: "Descoberta", caminho: r.id ?? "", resultado: r.ok ? `salva: ${texto}` : r.conteudo });
    return { ...base, is_error: !r.ok, content: r.conteudo };
  }
  const { metodo, caminho, corpo } = entrada;
  const corpoValido = corpo == null || typeof corpo === "string";
  if (bloco.name !== TESTAR_API.name || typeof metodo !== "string" || typeof caminho !== "string" || !corpoValido) {
    return { ...base, is_error: true, content: "Chamada inválida: informe `metodo`, `caminho` e `corpo` (texto JSON ou null)." };
  }
  const r = await testarApi({ metodo: metodo as Metodo, caminho, corpo: corpo as string | null | undefined }, sinal, registro);
  enviar({ tipo: "teste", metodo, caminho, resultado: r.status ? `HTTP ${r.status}` : r.conteudo });
  // Um 404 ou 422 é um resultado útil do teste; só é erro quando não houve resposta.
  return { ...base, is_error: r.status === undefined, content: r.conteudo };
}

/** Responde uma pergunta. Se todos os modelos falharem, a conversa volta ao estado anterior. */
export async function responder(
  conversa: Conversa,
  pergunta: string,
  enviar: (e: Evento) => void,
  sinal: AbortSignal,
  modelos: string[] = MODELOS,
): Promise<void> {
  const { mensagens } = conversa;
  const tamanhoInicial = mensagens.length;
  try {
    const cliente = new Anthropic();
    mensagens.push({ role: "user", content: pergunta });
    let atual = 0;
    let custo = SEM_CUSTO;
    let textoAceito = ""; // das rodadas concluídas, sem o texto parcial de quem falhou
    enviar({ tipo: "modelo", modelo: modelos[atual], texto: textoAceito });

    for (let rodada = 0; ; ) {
      let textoRodada = "";
      let blocos: Bloco[];
      try {
        blocos = await chamar(cliente, modelos[atual], conversa, rodada < MAX_RODADAS_DE_FERRAMENTA, (texto) => {
          textoRodada += texto;
          enviar({ tipo: "texto", texto });
        }, (mensagem) => {
          custo = somarChamada(custo, modelos[atual], mensagem);
          enviar({ tipo: "custo", custo });
        }, sinal);
      } catch (erro) {
        if (sinal.aborted || atual === modelos.length - 1 || !valeTentarOutro(erro)) throw erro;
        console.warn("[claude] troca de modelo:", modelos[atual], "->", modelos[atual + 1], (erro as Error).message);
        atual++;
        // Os testes já feitos estão em `mensagens`: o próximo modelo não os repete.
        enviar({ tipo: "modelo", modelo: modelos[atual], texto: textoAceito });
        continue;
      }

      mensagens.push({ role: "assistant", content: blocos });
      const chamadas = blocos.filter((b) => b.type === "tool_use");
      if (chamadas.length === 0) return;
      const resultados = await Promise.all(chamadas.map((c) => executar(conversa, c, enviar, sinal)));
      mensagens.push({ role: "user", content: resultados });
      enviar({ tipo: "texto", texto: "\n\n" });
      textoAceito += textoRodada + "\n\n";
      rodada++;
    }
  } catch (erro) {
    mensagens.length = tamanhoInicial;
    throw erro;
  }
}

export function explicarErro(erro: unknown): string {
  if (erro instanceof ErroVisivel) return erro.message;
  if (erro instanceof Anthropic.AuthenticationError) return "Chave do Claude inválida. Confira ANTHROPIC_API_KEY.";
  if (erro instanceof Anthropic.PermissionDeniedError) return "A chave do Claude não tem permissão para este uso.";
  if (erro instanceof Anthropic.RateLimitError) return "Limite de uso do Claude atingido. Aguarde um pouco e tente de novo.";
  if (erro instanceof Anthropic.BadRequestError) return "O Claude rejeitou a requisição. Veja o log do servidor.";
  if (erro instanceof Anthropic.APIConnectionError) return "Não foi possível conectar ao Claude. Tente novamente.";
  if (erro instanceof Anthropic.APIError) return "O Claude está indisponível no momento. Tente novamente.";
  if (!process.env.ANTHROPIC_API_KEY) return "Falha ao chamar o Claude: ANTHROPIC_API_KEY não está configurada.";
  return "Erro inesperado. Veja o log do servidor.";
}
