// Unit tests for lib/audit/trail.ts e para a lista de quem lê a trilha (U19, migração 064). Só dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTrailFilters, trailRange, trailHref, trailChanges, trailValue } from "../lib/audit/trail.ts";
import { AUDIT_LOG_READERS, READ_ONLY_ROLES, canReadAuditLog, isReadOnlyRole } from "../lib/rbac.ts";

const mig = readFileSync(new URL("../supabase/migrations/20261222000064_papel_auditor.sql", import.meta.url), "utf8");

test("trilha: só admin e auditor leem, como a política da 064", () => {
  assert.deepEqual([...AUDIT_LOG_READERS].sort(), ["admin", "auditor"]);
  assert.match(mig, /create policy audit_log_select_admin_auditor on public\.audit_log/);
  assert.match(mig, /is_admin\(\)\) or \(\(select public\.has_mfa\(\)\) and \(select public\.app_role\(\)\) = 'auditor'\)/);
  for (const r of ["admin", "auditor"]) assert.equal(canReadAuditLog(r), true, r);
  for (const r of ["analyst", "risk_owner", "ciso", "committee", "dpo", "visitante", null, undefined, ""]) assert.equal(canReadAuditLog(r), false, String(r));
});

test("papéis só leitura: visitante e auditor, barrados pelo gatilho do banco", () => {
  assert.deepEqual([...READ_ONLY_ROLES].sort(), ["auditor", "visitante"]);
  assert.match(mig, /raise exception 'Somente leitura: auditor não altera dados'/);
  assert.equal(isReadOnlyRole("auditor"), true);
  assert.equal(isReadOnlyRole("analyst"), false);
});

test("filtros: só valores no formato certo vão para a consulta", () => {
  const f = parseTrailFilters({ entidade: "vendor_risks", acao: "UPDATE", quem: "00000000-0000-0000-0000-00000000000B", de: "2026-12-01", ate: "2026-12-21", pagina: "3" });
  assert.deepEqual(f, { entity: "vendor_risks", action: "UPDATE", actor: "00000000-0000-0000-0000-00000000000b", from: "2026-12-01", to: "2026-12-21", page: 3 });
  const bad = parseTrailFilters({ entidade: "vendors; drop table x", acao: "TRUNCATE", quem: "eu", de: "ontem", ate: "2026/12/21", pagina: "-1" });
  assert.deepEqual(bad, { entity: undefined, action: undefined, actor: undefined, from: undefined, to: undefined, page: 1 });
  assert.equal(parseTrailFilters({ pagina: "5000" }).page, 1);
});

test("período: dia de Brasília em UTC, fim exclusivo no dia seguinte", () => {
  assert.deepEqual(trailRange({ from: "2026-12-21", to: "2026-12-21", page: 1 }), {
    gte: "2026-12-21T03:00:00.000Z",
    lt: "2026-12-22T03:00:00.000Z",
  });
  assert.deepEqual(trailRange({ to: "2026-12-31", page: 1 }), { gte: undefined, lt: "2027-01-01T03:00:00.000Z" });
});

test("paginação mantém os filtros", () => {
  assert.equal(trailHref({ entity: "vendors", action: "DELETE", page: 1 }, 2), "?entidade=vendors&acao=DELETE&pagina=2");
  assert.equal(trailHref({ page: 2 }, 1), "");
});

test("o que mudou: só os campos alterados, sem ruído", () => {
  const ch = trailChanges("UPDATE", { status: "aberto", title: "Risco sint", updated_at: "a" }, { status: "aceito", title: "Risco sint", updated_at: "b" });
  assert.deepEqual(ch, [{ field: "status", before: "aberto", after: "aceito" }]);
  assert.deepEqual(trailChanges("INSERT", null, { name: "Forn Sint", note: null }), [{ field: "name", before: null, after: "Forn Sint" }]);
  assert.deepEqual(trailChanges("DELETE", { name: "Forn Sint" }, null), [{ field: "name", before: "Forn Sint", after: null }]);
});

test("valor curto na tabela", () => {
  assert.equal(trailValue(null), "—");
  assert.equal(trailValue({ a: 1 }), '{"a":1}');
  assert.equal(trailValue("x".repeat(200)).length, 120);
});

// ---------------------------------------------------------------------------------------------------
// UX-12 (página 36): frases, busca segura, período, painel e CSV.
// ---------------------------------------------------------------------------------------------------
import {
  TRAIL_ENTITY,
  TRAIL_SUBJECT,
  cleanSearch,
  csvCell,
  readableChanges,
  readableValue,
  searchOr,
  trailLink,
  trailPeriod,
  trailPhrase,
  trailRecord,
} from "../lib/audit/trail.ts";

const mig080 = readFileSync(new URL("../supabase/migrations/20261223000080_trilha_exportacao.sql", import.meta.url), "utf8");

test("frases: verbo do mercado, situação em português e exportação", () => {
  assert.equal(trailPhrase({ action: "INSERT", entity: "vendor_decisions", before: null, after: { status: "vigente" } }), "Registrou a decisão");
  assert.equal(trailPhrase({ action: "UPDATE", entity: "assessments", before: { status: "em_andamento" }, after: { status: "em_revisao" } }), "Avaliação passou para em revisão");
  assert.equal(trailPhrase({ action: "UPDATE", entity: "vendors", before: { name: "A" }, after: { name: "B" } }), "Alterou o fornecedor");
  assert.equal(trailPhrase({ action: "DELETE", entity: "controls", before: {}, after: null }), "Excluiu o controle da biblioteca");
  assert.equal(trailPhrase({ action: "INSERT", entity: "trail_exports", before: null, after: { row_count: 12 } }), "Exportou a trilha (12 linhas)");
  assert.equal(trailPhrase({ action: "INSERT", entity: "tabela_nova", before: null, after: {} }), "Criou o registro");
});

test("registro: nome no lugar do código, com o fornecedor junto", () => {
  assert.equal(trailRecord({ action: "INSERT", entity: "vendors", before: null, after: { name: "Épsilon Analytics (fictício)" } }), "Épsilon Analytics (fictício)");
  assert.equal(trailRecord({ action: "UPDATE", entity: "vendor_risks", before: { title: "Chave sem rotação" }, after: { title: "Chave sem rotação" } }, "Ni Assinaturas"), "Chave sem rotação · Ni Assinaturas");
  assert.equal(trailRecord({ action: "INSERT", entity: "vendor_decisions", before: null, after: { vendor_id: "x" } }, "Eta Telecom"), "Eta Telecom");
  assert.equal(trailRecord({ action: "INSERT", entity: "answer_reviews", before: null, after: {} }), "Parecer da resposta");
});

test("antes e depois em português: vazio, datas, sim e não", () => {
  assert.equal(readableValue(null), "Vazio");
  assert.equal(readableValue("2027-12-21"), "21/12/2027");
  assert.equal(readableValue(true), "Sim");
  assert.equal(readableValue("condicional_b"), "Condicional B");
  assert.deepEqual(readableChanges([{ field: "verdict", before: null, after: "condicional_b" }, { field: "snapshot", before: null, after: {} }]), [
    { label: "Veredito", before: "Vazio", after: "Condicional B" },
  ]);
});

test("busca: só letras, números, espaço, ponto e hífen chegam ao filtro", () => {
  assert.equal(cleanSearch("Épsilon"), "Épsilon");
  assert.equal(cleanSearch("x),entity.eq.profiles,(a"), "x entity.eq.profiles a");
  assert.equal(cleanSearch("a*"), undefined);
  assert.equal(cleanSearch("  "), undefined);
  assert.equal(cleanSearch("a".repeat(80)).length, 60);
  const or = searchOr("Eta Telecom");
  assert.ok(!/[(),]Eta|Eta[(),]/.test(or.replace(/,/g, " ")));
  assert.match(or, /^after->>name\.ilike\.\*Eta Telecom\*,/);
});

test("período: 7 dias sem escolha; datas ganham do período; Tudo sem limite", () => {
  assert.equal(trailPeriod({ page: 1 }), "7");
  assert.equal(trailPeriod({ page: 1, period: "30", from: "2026-12-01" }), "datas");
  const now = new Date("2026-12-22T12:00:00.000Z");
  assert.deepEqual(trailRange({ page: 1 }, now), { gte: "2026-12-15T12:00:00.000Z" });
  assert.deepEqual(trailRange({ page: 1, period: "tudo" }, now), {});
  const f = parseTrailFilters({ assunto: "decisoes", periodo: "90", busca: "Eta", registro: "b14171f0-2595-4daf-8c8d-bbc0ea69cb67", ver: "42" });
  assert.equal(trailHref(f, 1), "?assunto=decisoes&registro=b14171f0-2595-4daf-8c8d-bbc0ea69cb67&busca=Eta&periodo=90");
  assert.equal(trailHref(f, 2, 42), "?assunto=decisoes&registro=b14171f0-2595-4daf-8c8d-bbc0ea69cb67&busca=Eta&periodo=90&pagina=2&ver=42");
  assert.equal(parseTrailFilters({ assunto: "__proto__", periodo: "365", ver: "1e3" }).subject, undefined);
  assert.equal(parseTrailFilters({ ver: "1e3" }).view, undefined);
});

test("assuntos cobrem toda tabela com nome na tela, cada uma uma vez só", () => {
  const all = Object.values(TRAIL_SUBJECT).flatMap((s) => s.entities);
  assert.equal(new Set(all).size, all.length);
  for (const e of Object.keys(TRAIL_ENTITY)) assert.ok(all.includes(e), e);
});

test("painel: link para a ficha do registro só quando existe tela", () => {
  const id = "b14171f0-2595-4daf-8c8d-bbc0ea69cb67";
  const v = "e5354250-7b14-431f-90a0-924d0140f37f";
  assert.deepEqual(trailLink({ action: "INSERT", entity: "vendor_decisions", entity_id: id, before: null, after: { vendor_id: v } }), {
    href: `/painel/fornecedores/${v}/decisoes/${id}`,
    label: "Abrir a ficha da decisão",
  });
  assert.equal(trailLink({ action: "DELETE", entity: "vendor_risks", entity_id: id, before: {}, after: null }), undefined);
  assert.equal(trailLink({ action: "UPDATE", entity: "profiles", entity_id: id, before: {}, after: {} }), undefined);
  assert.equal(trailLink({ action: "UPDATE", entity: "vendors", entity_id: "javascript:alert(1)", before: {}, after: {} }), undefined);
});

test("CSV: célula entre aspas e fórmula vira texto", () => {
  assert.equal(csvCell('diz "oi"'), '"diz ""oi"""');
  assert.equal(csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(csvCell("-1"), `"'-1"`);
  assert.equal(csvCell(null), '""');
});

test("080: exportar só admin e auditor com MFA, gravado antes do arquivo e sem alterar depois", () => {
  assert.match(mig080, /v_role not in \('admin', 'auditor'\)/);
  assert.match(mig080, /not public\.has_mfa\(\)/);
  assert.match(mig080, /force row level security/);
  assert.match(mig080, /trail_exports_no_update_delete/);
  assert.match(mig080, /after insert on public\.trail_exports[\s\S]*audit_row_change/);
  const route = readFileSync(new URL("../app/painel/trilha/csv/route.ts", import.meta.url), "utf8");
  assert.ok(route.indexOf('rpc("log_trail_export"') < route.indexOf("new NextResponse(\"\\uFEFF\""), "grava antes de entregar");
  assert.match(route, /if \(logErr\)[\s\S]{0,200}return text\(/);
});

// ---------------------------------------------------------------------------------------------------
// UX-12b (achados da homologação da UX-12): nomes de todas as tabelas, quem fez e papel em português.
// ---------------------------------------------------------------------------------------------------
import { TRAIL_ROLE, trailActor } from "../lib/audit/trail.ts";

// Tabelas com o gatilho audit_row_change no banco local em 22/12/2026 (consulta em pg_trigger).
const AUDITADAS = `acceptance_approvals action_disputes action_proposals acceptance_opinions answer_evidence_files assessments business_areas control_mappings controls
decision_rule_reviews evidence_files external_scans finding_risks findings indicator_targets mandatory_controls
org_settings processing_activities processing_activity_vendors profiles questionnaires ripd_screenings
risk_acceptance_letters risk_acceptances risk_appetite risk_closure_files risk_closure_requests risk_closure_approvals risk_review_requests score_blockers
score_domains score_grades score_verdicts scorecard_model_proposals scorecard_model_reviews scorecard_models
signup_allowlist trail_exports vendor_action_links vendor_contacts vendor_decisions vendor_requests vendor_risks
vendors visitor_invites evidence_receipt_keys email_preferences mfa_resets saved_views`.split(/\s+/);

test("toda tabela auditada tem nome em português e um assunto", () => {
  const all = Object.values(TRAIL_SUBJECT).flatMap((s) => s.entities);
  for (const t of AUDITADAS) {
    assert.ok(TRAIL_ENTITY[t], `sem nome: ${t}`);
    assert.ok(all.includes(t), `sem assunto: ${t}`);
  }
  assert.equal(trailPhrase({ action: "UPDATE", entity: "scorecard_model_proposals", before: { status: "pendente" }, after: { status: "cancelada" } }), "Proposta de mudança do modelo passou para cancelada");
  assert.equal(trailRecord({ action: "UPDATE", entity: "scorecard_model_proposals", before: {}, after: {} }), "Proposta de mudança do modelo");
  assert.equal(trailPhrase({ action: "UPDATE", entity: "evidence_receipt_keys", before: null, after: { rotated_at: "x" } }), "Trocou a chave do recibo de evidência");
});

test("quem fez: equipe, contato do fornecedor, rotina; papel do banco nunca aparece", () => {
  const team = new Map([["u1", "Tanilo Barbosa"]]);
  const contacts = new Map([["c1", "Contato Teste"]]);
  assert.deepEqual(trailActor({ actor_id: "u1", actor_role: "admin" }, team, contacts), { nome: "Tanilo Barbosa", papel: "Administrador" });
  assert.deepEqual(trailActor({ actor_id: "c1", actor_role: "postgres" }, team, contacts), { nome: "Contato Teste", papel: "Fornecedor" });
  assert.deepEqual(trailActor({ actor_id: null, actor_role: "postgres" }, team, contacts), { nome: "Rotina automática", papel: "Sistema" });
  assert.deepEqual(trailActor({ actor_id: "x", actor_role: "postgres" }, team, contacts), { nome: "Pessoa fora da equipe", papel: "Sem papel na equipe" });
  assert.deepEqual(readableChanges([{ field: "role", before: null, after: "admin" }]), [{ label: "Papel", before: "Vazio", after: "Administrador" }]);
});

test("papéis da trilha iguais ao ROLE_LABEL da tela", () => {
  const labels = readFileSync(new URL("../lib/vendors/labels.ts", import.meta.url), "utf8");
  const bloco = labels.slice(labels.indexOf("export const ROLE_LABEL"), labels.indexOf("};", labels.indexOf("export const ROLE_LABEL")));
  const pares = Object.fromEntries([...bloco.matchAll(/^\s+(\w+): "([^"]+)",?$/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(TRAIL_ROLE, pares);
});

test("CSV busca em lotes de 1.000 e avisa quando corta (achado da UX-12)", () => {
  const load = readFileSync(new URL("../lib/audit/trail-load.ts", import.meta.url), "utf8");
  assert.match(load, /const LOTE = 1000/);
  const route = readFileSync(new URL("../app/painel/trilha/csv/route.ts", import.meta.url), "utf8");
  assert.match(route, /trailAll\(supabase, f, TRAIL_EXPORT_MAX\)/);
  assert.match(route, /const rodape = truncated \?/);
});
