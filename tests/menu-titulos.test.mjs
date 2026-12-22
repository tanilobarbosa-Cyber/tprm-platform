// UX-0 (item 7): o título de cada tela é igual ao nome no menu (lib/nav/menu.ts).
// Confere, para cada item, a aba do navegador (metadata), o h1 e o último passo da trilha de navegação.
// Lê o código, não a tela. Só dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { MENU, menuLabel } from "../lib/nav/menu.ts";

const items = MENU.flatMap((g) => g.items);
const pageOf = (href) => `app${href}/page.tsx`;

test("todo item do menu aponta para uma tela que existe (sem 'em breve')", () => {
  for (const i of items) assert.ok(existsSync(pageOf(i.href)), `${i.href} sem página`);
  assert.equal(new Set(items.map((i) => i.href)).size, items.length, "endereço repetido no menu");
  assert.doesNotMatch(readFileSync("components/app/app-shell.tsx", "utf8"), /em breve/i);
});

test("aba, h1 e trilha de navegação com o nome do menu", () => {
  for (const { href, label } of items) {
    const src = readFileSync(pageOf(href), "utf8");
    const title = src.match(/metadata: Metadata = \{ title: "([^"]+)"/)?.[1];
    assert.equal(title, label, `${href}: aba`);
    if (href === "/painel") continue; // Início abre com a saudação; a aba e o menu dizem "Início".
    const h1 = src.match(/<h1[^>]*>([^<{]+)<\/h1>/)?.[1]?.trim();
    assert.equal(h1, label, `${href}: h1`);
    const crumbs = [...src.matchAll(/Breadcrumbs items=\{\[(.*?)\]\}/g)].map((m) => [...m[1].matchAll(/label: "([^"]+)"/g)].map((x) => x[1]).at(-1));
    assert.ok(crumbs.length > 0 && crumbs.every((c) => c === label), `${href}: trilha ${crumbs.join(", ")}`);
  }
});

test("menuLabel recusa endereço fora do menu", () => {
  assert.equal(menuLabel("/painel/privacidade/ropa"), "Operações (ROPA)");
  assert.throws(() => menuLabel("/painel/contratos"));
});
