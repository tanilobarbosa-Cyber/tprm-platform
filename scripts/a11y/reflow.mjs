// Corte em tela pequena (UX-4, item 10; WCAG 2.2, critério 1.4.10 Reflow).
// 320 px de largura equivale a 1280 px com zoom de 400%. Em cada tela, nada pode obrigar a
// rolar para o lado, exceto o que o próprio critério permite: tabela de dados, que rola
// dentro da própria caixa (overflow-x-auto). Falha o PR se a página inteira passar de 320 px.
// Roda contra o mesmo app local e os mesmos usuários sintéticos do axe.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { MENU } from "../../lib/nav/menu.ts";
import { entrarNoPortal, telasDoPortal } from "./portal.mjs";
import { percorrerTour, usarTema } from "./tour.mjs";
import { totp } from "./totp.mjs";

const BASE = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:3000";
const state = JSON.parse(readFileSync(process.env.A11Y_STATE ?? "/tmp/a11y-usuarios.json", "utf8"));
const REPORT = process.env.REFLOW_REPORT ?? "reflow-relatorio.md";
const WIDTH = 320;
const allMenu = [...new Set(MENU.flatMap((g) => g.items.map((i) => i.href)))];
const DETAIL = [
  ["/painel/fornecedores", /^\/painel\/fornecedores\/[0-9a-f-]{36}$/],
  ["/painel/avaliacoes", /^\/painel\/avaliacoes\/[0-9a-f-]{36}$/],
  ["/painel/privacidade/ropa", /^\/painel\/privacidade\/ropa\/[0-9a-f-]{36}$/],
  ["/painel/riscos", /^\/painel\/riscos\/[0-9a-f-]{36}$/],
  ["/painel/indicadores", /^\/painel\/indicadores\/(PRIV|TPRM|RISK)-\d{2}$/],
  ["/painel/questionarios?aba=criados", /^\/painel\/questionarios\/[0-9a-f-]{36}$/],
];
const PUBLIC = ["/", "/login", "/login/esqueci", "/fornecedor/entrar", "/visitante/entrar"];

async function login(page, email) {
  await page.goto(BASE + "/login");
  await page.fill("#email", email);
  await page.fill("#password", state.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/mfa/);
  if (30 - (Math.floor(Date.now() / 1000) % 30) < 3) await page.waitForTimeout(3500);
  await page.getByLabel("Código de 6 dígitos").fill(totp(state.users[email].secret));
  await page.waitForURL(/\/painel/, { timeout: 15000 });
}

/** Largura da página e os elementos que passam da tela (fora de caixas que rolam sozinhas). */
async function measure(page) {
  return page.evaluate((w) => {
    const scrolls = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === "auto" || ox === "scroll" || ox === "hidden") return true;
      }
      return false;
    };
    const wide = [];
    for (const el of document.body.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= w + 1 || scrolls(el)) continue;
      if (getComputedStyle(el).position === "fixed") continue;
      wide.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : ""} (${Math.round(r.right)} px)`);
    }
    // Só o elemento mais externo de cada caso interessa: os filhos dele passam junto.
    return { scrollWidth: document.documentElement.scrollWidth, wide: wide.slice(0, 5) };
  }, WIDTH);
}

const results = [];
async function check(page, who, path) {
  await page.goto(BASE + path);
  await page.waitForLoadState("networkidle");
  await medir(page, who, path);
}
async function medir(page, who, path) {
  const m = await measure(page);
  results.push({ who, path, ...m, ok: m.scrollWidth <= WIDTH + 1 });
}

const browser = await chromium.launch(process.env.A11Y_CHROMIUM ? { executablePath: process.env.A11Y_CHROMIUM } : {});
const ctxOpts = { viewport: { width: WIDTH, height: 720 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "dark" };
try {
  let ctx = await browser.newContext(ctxOpts);
  await usarTema(ctx, "dark");
  let page = await ctx.newPage();
  for (const p of PUBLIC) await check(page, "sem login", p);
  await ctx.close();

  for (const email of ["admin@example.com", "analista@example.com", "auditor@example.com"]) {
    ctx = await browser.newContext(ctxOpts);
    await usarTema(ctx, "dark");
    page = await ctx.newPage();
    await login(page, email);
    const pages = email === "admin@example.com" ? [...allMenu, "/painel/questionarios/montar?perfil=essencial", "/painel/questionarios/montar?perfil=essencial&passo=3"] : ["/painel"];
    if (email === "analista@example.com") {
      for (const [list, re] of DETAIL) {
        await page.goto(BASE + list);
        const href = (await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")))).find((h) => h && re.test(h));
        if (href) pages.push(href, ...(list === "/painel/fornecedores" ? [href + "/perfil-risco", href + "/editar", href + "/rating-externo"] : []));
      }
    }
    if (email === "auditor@example.com") pages.push("/painel/trilha");
    // Minha conta (UX-15, UX-15b). Antes estava no comitê, que não entra neste laço: a tela não era medida.
    if (email === "admin@example.com") pages.push("/painel/conta", "/painel/conta?aba=avisos", "/painel/conta?aba=aparencia");
    // UX-17b: formulário da Nova solicitação em tela própria.
    if (email === "analista@example.com") pages.push("/painel/solicitacoes/nova");
    for (const p of pages) await check(page, email.split("@")[0], p);
    await ctx.close();
  }
  // Tour do visitante: Início, seis paradas e o fim.
  ctx = await browser.newContext(ctxOpts);
  await usarTema(ctx, "dark");
  page = await ctx.newPage();
  await login(page, "visitante@example.com");
  await check(page, "visitante", "/painel");
  await percorrerTour(page, BASE, (nome) => medir(page, "visitante", nome));
  await ctx.close();
  // UX-17i1: portal do fornecedor.
  ctx = await browser.newContext(ctxOpts);
  await usarTema(ctx, "dark");
  await entrarNoPortal(ctx, state, BASE);
  page = await ctx.newPage();
  for (const p of await telasDoPortal(page, BASE)) await check(page, "contato", p);
  await ctx.close();
} finally {
  await browser.close();
}

const bad = results.filter((r) => !r.ok);
const lines = [`# Corte em tela pequena (${WIDTH} px, WCAG 1.4.10)`, "", "| Quem | Tela | Largura da página | Resultado |", "|---|---|---|---|"];
for (const r of results) lines.push(`| ${r.who} | ${r.path} | ${r.scrollWidth} px | ${r.ok ? "ok" : "corta"} |`);
if (bad.length) {
  lines.push("", "## O que passa da tela", "");
  for (const r of bad) lines.push(`- ${r.path} (${r.who}): ${r.wide.join("; ") || "sem elemento identificado"}`);
}
writeFileSync(REPORT, lines.join("\n") + "\n");
console.log(`${results.length} telas a ${WIDTH} px, ${bad.length} com corte. Relatório: ${REPORT}`);
for (const r of bad) console.log(`  corta: ${r.path} (${r.who}) ${r.scrollWidth}px :: ${r.wide.join("; ")}`);
process.exit(bad.length ? 1 : 0);
