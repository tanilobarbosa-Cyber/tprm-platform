// Teste de papel na tela (UX-1, item 8): cada papel só vê botão de gravar onde o banco aceitaria.
// Roda junto do axe (mesmo app local, mesmos usuários sintéticos de scripts/a11y/preparar.sh).
// Esconder não é controle: o banco continua recusando (docs/rbac.md). Este teste só garante que
// a tela não oferece o que o banco recusaria.
//  - Papel só leitura (visitante e auditor): nenhum formulário de gravar em nenhuma tela. Falha o PR.
//  - Demais papéis: a lista de botões vai para o relatório, para conferência a cada PR.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { MENU } from "../../lib/nav/menu.ts";
import { totp } from "./totp.mjs";

const BASE = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:3000";
const state = JSON.parse(readFileSync(process.env.A11Y_STATE ?? "/tmp/a11y-usuarios.json", "utf8"));
const REPORT = process.env.PAPEIS_REPORT ?? "papeis-relatorio.md";
const allMenu = [...new Set(MENU.flatMap((g) => g.items.map((i) => i.href)))];
const DETAIL = [
  ["/painel/fornecedores", /^\/painel\/fornecedores\/[0-9a-f-]{36}$/],
  ["/painel/avaliacoes", /^\/painel\/avaliacoes\/[0-9a-f-]{36}$/],
  ["/painel/privacidade/ropa", /^\/painel\/privacidade\/ropa\/[0-9a-f-]{36}$/],
  ["/painel/privacidade/ripd", /^\/painel\/privacidade\/ripd\/[0-9a-f-]{36}$/],
  ["/painel/questionarios", /^\/painel\/questionarios\/[0-9a-f-]{36}$/],
];
const ROLES = ["visitante", "auditor", "dono.ti", "ciso", "comite", "encarregado"];
const READ_ONLY = new Set(["visitante", "auditor"]);
// Formulários que não gravam nada de negócio: sair, filtros (GET) e marcar aviso como lido.
const IGNORE = /^(Sair|Filtrar|Buscar|Limpar|Marcar como lid[oa]s?|Aplicar)$/i;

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

/** Botões visíveis de formulários que gravam (POST ou ação do servidor), sem os ignorados. */
async function writeButtons(page) {
  const list = await page.$$eval("form", (forms) =>
    forms
      // Abrir um aviso do sino (data-aviso) só marca o aviso como lido: não é gravação de negócio.
      .filter((f) => !f.hasAttribute("data-aviso"))
      .filter((f) => f.hasAttribute("data-action-form") || (f.getAttribute("method") ?? "get").toLowerCase() !== "get" || f.querySelector('input[name^="$ACTION_ID"]') || !/^https?:/i.test(f.action))
      // Ação do React vira URL não http(s) (javascript:...); qualquer esquema assim conta como ação.
      // Botões dentro do form e os de fora ligados por form="id" (ex.: Salvar pareceres).
      .flatMap((f) => [...f.querySelectorAll('button:not([type="button"]), input[type="submit"]'), ...(f.id ? document.querySelectorAll(`button[form="${f.id}"]`) : [])])
      .filter((b) => b.offsetParent !== null || b.closest("details"))
      .map((b) => (b.innerText || b.value || b.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ")),
  );
  return [...new Set(list.filter((t) => t && !/^(Sair|Filtrar|Buscar|Limpar|Aplicar)$/i.test(t)))];
}

const rows = [];
const browser = await chromium.launch(process.env.A11Y_CHROMIUM ? { executablePath: process.env.A11Y_CHROMIUM } : {});
try {
  for (const who of ROLES) {
    const email = `${who}@example.com`;
    const ctx = await browser.newContext({ locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    const page = await ctx.newPage();
    await login(page, email);
    const pages = [...allMenu];
    for (const [list, re] of DETAIL) {
      await page.goto(BASE + list);
      const h = (await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")))).find((x) => x && re.test(x));
      if (h) pages.push(h);
    }
    for (const p of pages) {
      await page.goto(BASE + p);
      await page.waitForLoadState("networkidle");
      const path = new URL(page.url()).pathname;
      const buttons = (await writeButtons(page)).filter((t) => !IGNORE.test(t));
      rows.push({ who, p, path, buttons });
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

const fail = rows.filter((r) => READ_ONLY.has(r.who) && r.buttons.length);
const lines = ["# Botões de gravar por papel", "", "Papel só leitura não pode ver nenhum. Os demais ficam para conferência com docs/rbac.md.", ""];
lines.push("| Papel | Tela | Botões de gravar visíveis |", "|---|---|---|");
for (const r of rows) lines.push(`| ${r.who} | ${r.p}${r.path === r.p ? "" : ` (foi para ${r.path})`} | ${r.buttons.join("; ") || "nenhum"} |`);
writeFileSync(REPORT, lines.join("\n") + "\n");
console.log(`${rows.length} telas por papel verificadas; ${fail.length} com botão de gravar para papel só leitura. Relatório: ${REPORT}`);
for (const r of fail) console.log(`  ${r.who} ${r.p}: ${r.buttons.join("; ")}`);
process.exit(fail.length ? 1 : 0);
