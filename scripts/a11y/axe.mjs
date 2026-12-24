// Verificador de acessibilidade (axe) nas telas principais, por papel (UX-0b).
// Roda contra o app local apontado para o Supabase LOCAL (scripts/a11y/preparar.sh).
// Falha o PR em violação "serious" ou "critical" das regras WCAG 2.2 A/AA;
// as "moderate" e "minor" vão para o relatório sem falhar.
// Limite: o axe acha cerca de um terço dos problemas; não substitui a passada
// com leitor de tela nem a lista de conferência de docs/padrao-de-telas.md.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { MENU } from "../../lib/nav/menu.ts";
import { entrarNoPortal, telasDoPortal } from "./portal.mjs";
import { percorrerTour, usarTema } from "./tour.mjs";
import { totp } from "./totp.mjs";

const BASE = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:3000";
const state = JSON.parse(readFileSync(process.env.A11Y_STATE ?? "/tmp/a11y-usuarios.json", "utf8"));
const REPORT = process.env.A11Y_REPORT ?? "a11y-relatorio.md";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const GRAVE = new Set(["serious", "critical"]);

const allMenu = MENU.flatMap((g) => g.items.map((i) => i.href));
// Admin passa por todas as telas do menu e pelas fichas; os outros papéis, pela Início e
// pelas telas que são do dia a dia deles (o que cada um vê muda o conteúdo da página).
const PLAN = [
  { email: "admin@example.com", pages: [...allMenu, "@fornecedor", "@fornecedor-editar", "@fornecedor-nota", "@ropa", "@risco", "/painel/fornecedores/novo", "/painel/achados/novo", "/painel/biblioteca?aba=obrigatorios", "/painel/biblioteca?aba=setor", "/painel/biblioteca/TP-IAM-01", "/painel/areas?aba=areas&area=nova", "/painel/visitantes?aba=convites&convidar=1"] },
  { email: "analista@example.com", pages: ["/painel", "/painel/avaliacoes", "/painel/solicitacoes", "/painel/solicitacoes/nova", "/painel/solicitacoes?aba=recusadas", "/painel/avaliacoes?aba=fornecedor", "/painel/achados", "/painel/biblioteca?aba=obrigatorios", "/painel/questionarios?aba=criados", "/painel/questionarios/montar?perfil=essencial", "/painel/questionarios/montar?passo=1", "/painel/questionarios/montar?perfil=essencial&passo=3", "/painel/questionarios/montar?perfil=essencial&passo=4", "/painel/indicadores/RISK-03", "/painel/indicadores/TPRM-01"] },
  { email: "dono.ti@example.com", pages: ["/painel", "/painel/riscos", "/painel/riscos/aceites", "/painel/achados", "/painel/indicadores", "/painel/indicadores/PRIV-04"] },
  { email: "encarregado@example.com", pages: ["/painel", "/painel/privacidade/ropa", "/painel/privacidade/ropa/nova", "/painel/privacidade/ripd"] },
  { email: "ciso@example.com", pages: ["/painel", "/painel/modelo-scorecard", "/painel/modelo-scorecard?aba=propostas", "/painel/modelo-scorecard?aba=versoes", "/painel/riscos/apetite", "/painel/indicadores?aba=privacidade", "/painel/indicadores/PRIV-02"] },
  { email: "comite@example.com", pages: ["/painel", "/painel/indicadores", "/painel/conta", "/painel/conta?aba=papel", "/painel/conta?aba=avisos", "/painel/conta?aba=aparencia"] },
  { email: "auditor@example.com", pages: ["/painel", "/painel/trilha", "/painel/trilha?periodo=tudo"] },
  // Início do visitante; o tour é percorrido inteiro mais abaixo.
  { email: "visitante@example.com", pages: ["/painel"] },
];
const PUBLIC = ["/", "/login", "/login/esqueci", "/fornecedor/entrar", "/visitante/entrar"];

async function firstDetail(page, list, pattern) {
  await page.goto(BASE + list);
  const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
  return hrefs.find((h) => h && pattern.test(h));
}

async function login(page, email) {
  await page.goto(BASE + "/login");
  await page.fill("#email", email);
  await page.fill("#password", state.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/mfa/);
  // Espera virar a janela de 30 s se faltar pouco, para o código não vencer no meio.
  if (30 - (Math.floor(Date.now() / 1000) % 30) < 3) await page.waitForTimeout(3500);
  await page.getByLabel("Código de 6 dígitos").fill(totp(state.users[email].secret));
  await page.waitForURL(/\/painel/, { timeout: 15000 });
}

const results = [];
async function check(page, who, path, scheme) {
  const resp = await page.goto(BASE + path);
  await page.waitForLoadState("networkidle");
  await analisar(page, who, path, scheme, resp?.status() ?? 0);
}
async function analisar(page, who, path, scheme, status = 200) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  results.push({ who, path, scheme, status, url: page.url(), violations: r.violations });
}

const browser = await chromium.launch(
  process.env.A11Y_CHROMIUM ? { executablePath: process.env.A11Y_CHROMIUM } : {},
);
try {
  for (const scheme of ["dark", "light"]) {
    const ctx = await browser.newContext({ colorScheme: scheme, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    await usarTema(ctx, scheme);
    const page = await ctx.newPage();
    for (const p of PUBLIC) await check(page, "sem login", p, scheme);
    await ctx.close();
  }
  for (const { email, pages } of PLAN) {
    // Admin nos dois temas (todas as telas); os demais só no tema escuro, o padrão do app.
    for (const scheme of email === "admin@example.com" ? ["dark", "light"] : ["dark"]) {
      const ctx = await browser.newContext({ colorScheme: scheme, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
      await usarTema(ctx, scheme);
      const page = await ctx.newPage();
      await login(page, email);
      for (let p of pages) {
        if (p === "@fornecedor") p = await firstDetail(page, "/painel/fornecedores", /^\/painel\/fornecedores\/[0-9a-f-]{36}$/);
        // UX-17d: Editar fornecedor (página 14), com as abas e o quadro "O que vai mudar".
        if (p === "@fornecedor-editar") {
          const f = await firstDetail(page, "/painel/fornecedores", /^\/painel\/fornecedores\/[0-9a-f-]{36}$/);
          p = f ? f + "/editar" : null;
        }
        // UX-17e: Nota externa (página 16).
        if (p === "@fornecedor-nota") {
          const f = await firstDetail(page, "/painel/fornecedores", /^\/painel\/fornecedores\/[0-9a-f-]{36}$/);
          p = f ? f + "/rating-externo" : null;
        }
        if (p === "@risco") p = await firstDetail(page, "/painel/riscos", /^\/painel\/riscos\/[0-9a-f-]{36}$/);
        if (p === "@ropa") p = await firstDetail(page, "/painel/privacidade/ropa", /^\/painel\/privacidade\/ropa\/[0-9a-f-]{36}$/);
        if (!p) continue;
        await check(page, email.split("@")[0], p, scheme);
      }
      await ctx.close();
    }
  }
  // Tour do visitante, nos dois temas: seis paradas e o fim.
  for (const scheme of ["dark", "light"]) {
    const ctx = await browser.newContext({ colorScheme: scheme, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    await usarTema(ctx, scheme);
    const page = await ctx.newPage();
    await login(page, "visitante@example.com");
    await percorrerTour(page, BASE, (nome) => analisar(page, "visitante", nome, scheme));
    await ctx.close();
  }
  // UX-17i1: portal do fornecedor nos dois temas (quem usa é gente de fora).
  for (const scheme of ["dark", "light"]) {
    const ctx = await browser.newContext({ colorScheme: scheme, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    await usarTema(ctx, scheme);
    await entrarNoPortal(ctx, state, BASE);
    const page = await ctx.newPage();
    for (const p of await telasDoPortal(page, BASE)) await check(page, "contato", p, scheme);
    await ctx.close();
  }
} finally {
  await browser.close();
}

const lines = ["# Verificador de acessibilidade (axe)", "", `Regras: ${TAGS.join(", ")}. Falha em impacto grave (serious, critical).`, ""];
lines.push("| Quem | Tela | Tema | Graves | Outras |", "|---|---|---|---|---|");
let graves = 0;
for (const r of results) {
  const g = r.violations.filter((v) => GRAVE.has(v.impact));
  graves += g.length;
  lines.push(`| ${r.who} | ${r.path}${r.url.endsWith(r.path) ? "" : ` (foi para ${new URL(r.url).pathname})`} | ${r.scheme} | ${g.length} | ${r.violations.length - g.length} |`);
}
lines.push("", "## Detalhe", "");
for (const r of results) {
  for (const v of r.violations) {
    lines.push(`- **${v.impact}** \`${v.id}\` em ${r.path} (${r.who}, ${r.scheme}): ${v.help}. ${v.nodes.length} elemento(s), ex.: \`${v.nodes[0]?.target.join(" ")}\``);
  }
}
writeFileSync(REPORT, lines.join("\n") + "\n");
console.log(`${results.length} telas verificadas, ${graves} violação(ões) grave(s). Relatório: ${REPORT}`);
process.exit(graves > 0 ? 1 : 0);
