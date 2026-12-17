// Carga inicial: copia os arquivos antigos de dados/ para o Postgres de DATABASE_URL, já com as migrations aplicadas.
// Só lê os arquivos e nunca apaga linhas do banco. O app não usa mais esses arquivos.
// Antes de confirmar, remonta cada arquivo a partir do banco: se um byte mudar, desfaz tudo.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const raiz = path.join(import.meta.dirname, "..");
const pasta = process.env.PASTA_CONVERSAS || path.join(raiz, "dados", "conversas");
const arquivoDescobertas = process.env.ARQUIVO_DESCOBERTAS || path.join(raiz, "dados", "descobertas.md");
const CABECALHO = `# Descobertas da IA

Salvas pela própria IA depois de testar na clínica de testes. Corrija ou apague qualquer linha que estiver errada.

`;
const LINHA = /^- D(\d+) \((\d\d)\/(\d\d)\/(\d{4}), ([A-Z]+) (\S+) → (\d{3})\): (.+)$/;

if (!process.env.DATABASE_URL) throw new Error("Defina DATABASE_URL.");
const banco = new pg.Client({ connectionString: process.env.DATABASE_URL });
await banco.connect();
try {
  await banco.query("begin");

  const nomes = (await readdir(pasta)).filter((n) => n.endsWith(".json"));
  for (const nome of nomes) {
    const original = await readFile(path.join(pasta, nome), "utf8");
    const c = JSON.parse(original);
    if (nome !== `${c.id}.json`) throw new Error(`${nome}: o id não corresponde ao nome do arquivo.`);
    // Em nova importação, só atualiza o que não é mais recente no banco.
    await banco.query(
      `insert into conversas (id, titulo, mensagens, trocas, registro, usada_em)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (id) do update set titulo = excluded.titulo, mensagens = excluded.mensagens,
         trocas = excluded.trocas, registro = excluded.registro, usada_em = excluded.usada_em
       where excluded.usada_em >= conversas.usada_em`,
      [c.id, c.titulo, JSON.stringify(c.mensagens), JSON.stringify(c.trocas),
        c.registro === undefined ? null : JSON.stringify(c.registro), new Date(c.usadaEm).toISOString()],
    );
    const { rows: [l] } = await banco.query(
      "select id, titulo, mensagens, trocas, registro, usada_em from conversas where id = $1", [c.id],
    );
    const remontada = JSON.stringify({
      id: l.id, titulo: l.titulo, mensagens: l.mensagens, trocas: l.trocas,
      registro: l.registro ?? undefined, usadaEm: l.usada_em.getTime(),
    });
    if (remontada !== original) throw new Error(`${nome}: o banco não ficou igual ao arquivo.`);
  }

  const md = await readFile(arquivoDescobertas, "utf8");
  if (!md.startsWith(CABECALHO)) throw new Error("descobertas.md: cabeçalho fora do padrão.");
  const linhas = md.slice(CABECALHO.length).split("\n").filter(Boolean);
  const ids: number[] = [];
  for (const linha of linhas) {
    const m = LINHA.exec(linha);
    if (!m) throw new Error(`descobertas.md: linha fora do formato: ${linha.slice(0, 80)}`);
    const [, id, dia, mes, ano, metodo, caminho, status, texto] = m;
    ids.push(Number(id));
    // Não sobrescreve: se a linha do banco for diferente, a conferência abaixo acusa.
    await banco.query(
      `insert into descobertas (id, data, metodo, caminho, status, texto)
       values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing`,
      [id, `${ano}-${mes}-${dia}`, metodo, caminho, status, texto],
    );
  }
  const { rows } = await banco.query(
    `select format('- D%s (%s, %s %s → %s): %s', id, to_char(data, 'DD/MM/YYYY'), metodo, caminho, status, texto) as linha
     from descobertas where id = any($1::int[]) order by id`, [ids],
  );
  const remontado = CABECALHO + rows.map((r) => r.linha + "\n").join("");
  if (remontado !== md) throw new Error("descobertas.md: o banco não ficou igual ao arquivo.");

  await banco.query("commit");
  console.log(`Conferido byte a byte: ${nomes.length} conversas e ${linhas.length} descobertas.`);
} catch (erro) {
  await banco.query("rollback");
  throw erro;
} finally {
  await banco.end();
}
