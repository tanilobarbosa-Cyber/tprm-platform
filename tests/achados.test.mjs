// Unit tests for lib/vendors/achados.ts (UX-9, tela Achados e planos). Run: npm test. Synthetic data only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { achadosCsv, comQuemTexto, contar, faltaRisco, filtrar, montar, prazoCurto, situacao } from "../lib/vendors/achados.ts";

const EU = "u-eu";
const OUTRO = "u-outro";
const f = (id, extra = {}) => ({ id, vendor_id: "v1", vendor_name: "Gama Logística (fictício)", title: `Achado ${id}`, severity: "medio", status: "aberto", due_date: "2026-12-28", owner_id: null, ...extra });
const a = (id, finding_id, extra = {}) => ({ id, finding_id, owner_party: "interno", owner_id: null, status: "aberta", due_date: "2026-12-28", submitted_by: null, ...extra });
const analista = { userId: EU, role: "analyst" };

test("evidência esperando validação: analista que não enviou valida", () => {
  const l = situacao(f("f1"), [a("a1", "f1", { status: "aguardando_validacao", submitted_by: OUTRO })], analista);
  assert.equal(l.comQuem, "voce");
  assert.equal(l.passo, "validar");
  assert.equal(l.ancora, "acao-a1");
  assert.equal(l.paraValidar, true);
  assert.equal(l.meu, true);
});

test("segregação: quem enviou a evidência ou é dono da ação não valida", () => {
  const enviou = situacao(f("f1"), [a("a1", "f1", { status: "aguardando_validacao", submitted_by: EU })], analista);
  assert.equal(enviou.passo, "ver_plano");
  assert.equal(comQuemTexto(enviou), "Analista de risco");
  const dono = situacao(f("f1"), [a("a1", "f1", { status: "aguardando_validacao", submitted_by: OUTRO, owner_id: EU })], analista);
  assert.equal(dono.passo, "ver_plano");
});

test("papel sem validação (CISO, dono de negócio) só vê o plano", () => {
  const l = situacao(f("f1"), [a("a1", "f1", { status: "aguardando_validacao", submitted_by: OUTRO })], { userId: EU, role: "ciso" });
  assert.equal(l.passo, "ver_plano");
  assert.equal(l.comQuem, "analista");
});

test("ação com o fornecedor: equipe cobra pelo plano, outros veem a ação", () => {
  const acoes = [a("a1", "f1", { owner_party: "fornecedor" })];
  const eq = situacao(f("f1"), acoes, analista);
  assert.equal(eq.comQuem, "fornecedor");
  assert.equal(eq.passo, "cobrar");
  assert.equal(eq.ancora, "plano");
  assert.equal(eq.comFornecedor, true);
  const dono = situacao(f("f1"), acoes, { userId: EU, role: "risk_owner" });
  assert.equal(dono.passo, "ver_plano");
  assert.equal(dono.ancora, "acao-a1");
});

test("ação interna: mostra o nome do dono ou Você", () => {
  const nome = (id) => (id === OUTRO ? "Dono do Negócio (fictício)" : null);
  const l = situacao(f("f1"), [a("a1", "f1", { owner_id: OUTRO })], { ...analista, nome });
  assert.equal(comQuemTexto(l), "Dono do Negócio (fictício)");
  const minha = situacao(f("f1"), [a("a1", "f1", { owner_id: EU })], { ...analista, nome });
  assert.equal(comQuemTexto(minha), "Você");
  assert.equal(minha.meu, true);
});

test("sem plano: equipe cria plano, ações concluídas não contam", () => {
  const l = situacao(f("f1"), [a("a1", "f1", { status: "concluida" }), a("a2", "outro")], analista);
  assert.equal(l.comQuem, "sem_plano");
  assert.equal(l.passo, "criar_plano");
  assert.equal(situacao(f("f1"), [], { userId: EU, role: "visitante" }).passo, "ver_plano");
});

test("montar: vencidos primeiro, depois severidade, depois prazo; contar e filtrar", () => {
  const hoje = "2026-12-22";
  const linhas = montar(
    [
      f("baixo-longe", { severity: "baixo", due_date: "2027-02-02" }),
      f("alto-perto", { severity: "alto", due_date: "2026-12-28" }),
      f("medio-vencido", { severity: "medio", due_date: "2026-12-19" }),
      f("alto-vencido", { severity: "alto", due_date: "2026-12-21" }),
    ],
    [a("a1", "alto-perto", { owner_party: "fornecedor" }), a("a2", "baixo-longe", { status: "aguardando_validacao", submitted_by: OUTRO })],
    { ...analista, hoje },
  );
  assert.deepEqual(linhas.map((l) => l.id), ["alto-vencido", "medio-vencido", "alto-perto", "baixo-longe"]);
  assert.deepEqual(contar(linhas), { abertos: 4, vencidos: 2, paraValidar: 1, comFornecedor: 1, semRisco: 0 });
  assert.deepEqual(filtrar(linhas, "vencidos").map((l) => l.id), ["alto-vencido", "medio-vencido"]);
  assert.deepEqual(filtrar(linhas, "para_validar").map((l) => l.id), ["baixo-longe"]);
  assert.deepEqual(filtrar(linhas, "com_fornecedor").map((l) => l.id), ["alto-perto"]);
  assert.deepEqual(filtrar(linhas, "meus").map((l) => l.id), ["baixo-longe"]);
  assert.equal(filtrar(linhas, "todos").length, 4);
});

test("prazoCurto: venceu há N dias, ontem, hoje; data no resto", () => {
  assert.equal(prazoCurto("2026-12-19", "2026-12-22"), "Venceu há 3 dias");
  assert.equal(prazoCurto("2026-12-21", "2026-12-22"), "Venceu ontem");
  assert.equal(prazoCurto("2026-12-22", "2026-12-22"), "Vence hoje");
  assert.equal(prazoCurto("2026-12-28", "2026-12-22"), null);
});

test("CSV: cabeçalho, separador ; e título com fórmula vira texto", () => {
  const linhas = montar([f("f1", { title: '=HYPERLINK("x";"y")' })], [], { ...analista, hoje: "2026-12-22" });
  const csv = achadosCsv(linhas, { critico: "Crítico", alto: "Alto", medio: "Moderado", baixo: "Baixo" }, (d) => d.split("-").reverse().join("/"));
  const [head, row] = csv.trim().split("\r\n");
  assert.equal(head, "fornecedor;achado;severidade;com_quem;prazo;vencido;para_validar;com_fornecedor;proximo_passo;grave_sem_risco");
  assert.ok(row.includes(`"'=HYPERLINK(""x"";""y"")"`));
  assert.ok(row.endsWith(";Moderado;Sem plano;28/12/2026;não;não;não;Criar plano;não"));
});

test("R6: achado alto ou crítico pede risco aberto ligado ou motivo", () => {
  const g = (severity, riscos = [], motivo = null) => faltaRisco({ severity, riscos, risk_waiver_reason: motivo });
  assert.equal(g("critico"), true);
  assert.equal(g("alto", ["encerrado"]), true, "risco encerrado não cobre achado aberto");
  assert.equal(g("alto", ["encerrado", "aberto"]), false);
  assert.equal(g("critico", [], "Coberto por outro processo sintético"), false);
  assert.equal(g("medio"), false);
  const linhas = montar([f("a", { sem_risco: true }), f("b")], [], { ...analista, hoje: "2026-12-22" });
  assert.deepEqual(filtrar(linhas, "sem_risco").map((l) => l.id), ["a"]);
  assert.equal(contar(linhas).semRisco, 1);
});

test("sem ação: 'Criar plano' abre o achado, não o fim da página (item 129)", () => {
  const l = situacao(f("f1"), [], analista);
  assert.equal(l.passo, "criar_plano");
  assert.equal(l.ancora, "achado-f1");
});
