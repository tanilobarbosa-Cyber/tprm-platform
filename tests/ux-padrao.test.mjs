// Trava do padrão de telas (docs/padrao-de-telas.md). Lê o código das telas, sem abrir navegador.
// Funciona como catraca: o que já existia está em tests/ux-padrao.base.json e só pode diminuir;
// arquivo novo começa com zero. Corrigiu uma tela? Diminua (ou apague) o número dela na base.
// Nunca aumente a base para fazer o teste passar: corrija a tela.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (p) => readFileSync(root + p, "utf8");
const files = ["app", "components"]
  .flatMap((d) => readdirSync(root + d, { recursive: true }).map((f) => `${d}/${f}`.replaceAll("\\", "/")))
  .filter((f) => f.endsWith(".tsx"))
  .sort();

/** Tira comentários: a regra vale para o que a pessoa lê, não para a nota de quem programa. */
export const withoutComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}(,])\/\/[^\n]*/g, "$1");

/** Texto de uma chamada, do nome até o parêntese que a fecha. */
const callText = (src, start) => {
  let depth = 0;
  for (let i = src.indexOf("(", start); i < src.length; i++) {
    if (src[i] === "(") depth++;
    if (src[i] === ")" && --depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
};

export const rules = {
  // O servidor roda em UTC: sem timeZone, depois das 21h a data aparece no dia seguinte.
  "data-sem-fuso": (src) =>
    [...src.matchAll(/toLocaleDateString\(|toLocaleTimeString\(|Intl\.DateTimeFormat\(|(?<=new Date\([^()]*\)\.)toLocaleString\(/g)]
      .filter((m) => !callText(src, m.index).includes("timeZone")).length,
  // Quem usa a tela não conhece o banco nem a numeração das migrações.
  "termo-tecnico": (src) =>
    (src.match(/migra(?:ção|ções) \d{3}|SQL Editor|rode o seed|calculado pelo banco|append-only|\bRLS\b/gi) ?? []).length,
  // UX-5, item 26: "controle(s)" e "1 altos" viram plural certo com lib/plural.ts.
  "plural-com-parenteses": (src) => (src.match(/(?<![.\w])[a-zà-ú]+\((?:s|es)\)/g) ?? []).length,
  // Cor sai dos tokens de app/globals.css; assim a marca e o tema escuro mudam num lugar só.
  "cor-fora-do-token": (src) =>
    (src.match(/#[0-9a-f]{6}\b|\b(?:bg|text|border|ring|fill|stroke)-(?:red|green|amber|yellow|teal|blue|emerald|orange|slate|gray|zinc|indigo|violet|sky)-\d{2,3}\b/gi) ?? []).length,
};

const base = JSON.parse(read("tests/ux-padrao.base.json"));

for (const [rule, count] of Object.entries(rules)) {
  test(`padrão de telas: ${rule} não aumenta`, () => {
    const worse = files
      .map((f) => ({ f, now: count(withoutComments(read(f))), was: base[rule]?.[f] ?? 0 }))
      .filter(({ now, was }) => now > was)
      .map(({ f, now, was }) => `${f}: ${now} (base ${was})`);
    assert.deepEqual(worse, [], `Corrija a tela conforme docs/padrao-de-telas.md, regra ${rule}`);
  });
}

test("padrão de telas: toda página está no inventário do guia", () => {
  const guide = read("docs/padrao-de-telas.md");
  const missing = files.filter((f) => /(^|\/)page\.tsx$/.test(f) && !guide.includes(`\`${f}\``));
  assert.deepEqual(missing, [], "Tela nova: registre o arquivo e o desenho dela no inventário de docs/padrao-de-telas.md");
});

test("padrão de telas: as regras reconhecem o erro e aceitam o certo", () => {
  assert.equal(rules["data-sem-fuso"]('new Date(x).toLocaleString("pt-BR")'), 1);
  assert.equal(rules["data-sem-fuso"]('d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })'), 0);
  assert.equal(rules["data-sem-fuso"]('total.toLocaleString("pt-BR")'), 0);
  assert.equal(rules["termo-tecnico"](withoutComments("// migração 055\n<p>Confira a migração 055</p>")), 1);
  assert.equal(rules["plural-com-parenteses"]("<p>{n} controle(s) e {m} parecer(es)</p>"), 2);
  assert.equal(rules["plural-com-parenteses"]("x.test(s); setState(s); JSON.stringify(s)"), 0);
  assert.equal(rules["cor-fora-do-token"]('<p className="bg-red-500 text-primary" />'), 1);
});
