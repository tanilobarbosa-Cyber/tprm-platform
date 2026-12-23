// UX-16b (item 40, página 13): visões salvas, filtros canônicos, lote e CSV da lista. Só dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filtrosCanonicos, visaoAtiva, VISOES_PRONTAS, idsDoLote, LOTE_MAX } from "../lib/vendors/visoes.ts";
import { fornecedoresCsv, idsDaUrl, limiteReavaliacao } from "../lib/vendors/lista.ts";

const STATUS = ["em_contratacao", "ativo", "encerrado"];
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const mig = readFileSync(new URL("../supabase/migrations/20261223000087_visoes_salvas.sql", import.meta.url), "utf8");
const checkRe = new RegExp(mig.match(/query ~ '([^']+)'/)[1]);

test("filtros canônicos: ordem fixa, só chaves e valores conhecidos", () => {
  assert.equal(filtrosCanonicos({ critico: "1", tier: "1", ok: "salvo", erro: "x" }, STATUS), "tier=1&critico=1");
  assert.equal(filtrosCanonicos({ tier: "9", status: "inventado", dono: "x", reavaliar: "30" }, STATUS), "");
  assert.equal(filtrosCanonicos({ area: A, status: "ativo", reavaliar: "60" }, STATUS), `area=${A}&status=ativo&reavaliar=60`);
  assert.equal(filtrosCanonicos({ area: "sem" }, STATUS), "area=sem");
});

test("busca com acento, espaço e caracteres estranhos passa na check do banco", () => {
  for (const q of ["Épsilon Analytics", "Ni (assinaturas)!", "a&b=c", "x".repeat(200), "'; drop table x; --"]) {
    const f = filtrosCanonicos({ q, tier: "2" }, STATUS);
    assert.ok(checkRe.test(f), `recusado: ${f}`);
    assert.ok(f.length <= 300);
  }
  assert.equal(filtrosCanonicos({ q: "   " }, STATUS), "");
});

test("toda visão pronta passa na check do banco e marca a aba certa", () => {
  for (const v of VISOES_PRONTAS) assert.ok(checkRe.test(v.query), v.nome);
  assert.equal(visaoAtiva("", VISOES_PRONTAS)?.id, "todos");
  assert.equal(visaoAtiva("critico=1", VISOES_PRONTAS)?.id, "criticos");
  assert.equal(visaoAtiva("tier=1&critico=1", VISOES_PRONTAS), undefined);
});

test("reavaliar em 60 dias conta do dia de hoje, sem fuso", () => {
  assert.equal(limiteReavaliacao("2026-12-23"), "2027-02-21");
  assert.equal(limiteReavaliacao("2026-12-31", 1), "2027-01-01");
});

test("lote: só UUID, sem repetição; o limite é da ação", () => {
  assert.deepEqual(idsDoLote([A, A, "x", B, "1; drop"]), [A, B]);
  assert.equal(LOTE_MAX, 25);
  assert.deepEqual(idsDaUrl(`${A},${B},${A},nada`), [A, B]);
  assert.deepEqual(idsDaUrl(undefined), []);
});

test("CSV: cabeçalho, ';' e texto que vira fórmula fica literal", () => {
  const csv = fornecedoresCsv(
    [
      { name: "=HYPERLINK(\"x\")", service_category: "SaaS; RH", area: "TI", tier: 1, status: "ativo", is_critical: true, maior_risco: 20, riscos_abertos: 2, next_review_at: "2027-01-05", dono: "Dono Fictício" },
      { name: "Kapa Limpeza", service_category: "Facilities", area: null, tier: null, status: "ativo", is_critical: false, maior_risco: 0, riscos_abertos: 0, next_review_at: null, dono: null },
    ],
    { ativo: "Ativo" },
    (d) => d.split("-").reverse().join("/"),
  );
  const [head, l1, l2] = csv.trim().split("\r\n");
  assert.equal(head, "fornecedor;categoria;area;tier;situacao;critico;riscos_abertos;maior_risco_residual;reavaliacao;dono_de_negocio");
  assert.ok(l1.startsWith(`"'=HYPERLINK(""x"")";"SaaS; RH";TI;Tier 1;Ativo;sim;2;20;05/01/2027;Dono Fictício`));
  assert.equal(l2, "Kapa Limpeza;Facilities;;sem tiering;Ativo;não;0;;;");
});

test("migração 087: RLS forçada, só a própria pessoa lê, trilha e trava de visitante", () => {
  assert.match(mig, /force row level security/);
  assert.match(mig, /user_id = \(select auth\.uid\(\)\) and \(select public\.has_mfa\(\)\)/);
  assert.match(mig, /saved_views_audit[\s\S]*audit_row_change/);
  assert.match(mig, /zz_block_visitor_writes/);
  assert.match(mig, /revoke all on public\.saved_views from anon, authenticated/);
  assert.doesNotMatch(mig, /grant (insert|update|delete)/i);
});
