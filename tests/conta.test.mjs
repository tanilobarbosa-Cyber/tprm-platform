// UX-15 (Minha conta, página 39): quadro "O que o seu papel pode fazer" e quem mexe na segurança.
// Lê o código, sem navegador. Só dados sintéticos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { PAPEL_RESUMO, podeMudarSeguranca } from "../lib/conta/papeis.ts";

const labels = readFileSync("lib/vendors/labels.ts", "utf8");
const papeis = [...labels.slice(labels.indexOf("ROLE_LABEL")).split("};")[0].matchAll(/^\s+(\w+): "/gm)].map((m) => m[1]);

test("todo papel tem o quadro Pode / Precisa de outra pessoa / Não pode", () => {
  assert.ok(papeis.length >= 8);
  for (const p of papeis) {
    const r = PAPEL_RESUMO[p];
    assert.ok(r, `${p} sem quadro`);
    for (const k of ["pode", "precisa", "naoPode"]) assert.ok(r[k].length > 5, `${p}.${k}`);
  }
});

test("visitante não mexe em senha nem app autenticador; os demais papéis mexem", () => {
  assert.equal(podeMudarSeguranca("visitante"), false);
  assert.equal(podeMudarSeguranca(null), false);
  for (const p of papeis.filter((x) => x !== "visitante")) assert.equal(podeMudarSeguranca(p), true, p);
});

test("segurança: senha atual na troca, código do app atual antes de outro app, e sessão própria (sem chave de serviço)", () => {
  const src = readFileSync("components/conta/seguranca.tsx", "utf8");
  assert.match(src, /updateUser\(\{ password: nova, current_password: atual \}\)/);
  // O app antigo só sai depois do novo verificado.
  assert.ok(src.indexOf('challengeAndVerify({ factorId: novo.id') < src.indexOf("unenroll({ factorId: principal.id })"));
  assert.match(src, /signOut\(\{ scope: "others" \}\)/);
  assert.doesNotMatch(src + readFileSync("app/painel/conta/page.tsx", "utf8"), /SERVICE_ROLE|service_role|admin\./);
});

test("todo aviso do banco que vai por e-mail para a equipe tem texto próprio (106: risco_novo)", async () => {
  const { KINDS_EQUIPE } = await import("../lib/conta/avisos.ts");
  assert.ok(KINDS_EQUIPE.includes("risco_novo"));
  const texto = readFileSync("lib/email/template.ts", "utf8");
  for (const k of KINDS_EQUIPE) assert.match(texto, new RegExp(`\\b${k}: \\{`), k);
});

test("107: desligar qualquer grupo de avisos é aceito pelo banco (o risco_novo da 106 dava erro)", async () => {
  const { KINDS_EQUIPE } = await import("../lib/conta/avisos.ts");
  const dir = "supabase/migrations/";
  // A regra que vale é a da migração mais recente que recria a função.
  const ultima = readdirSync(dir).sort().filter((f) => /function public\.set_email_preferences/i.test(readFileSync(dir + f, "utf8"))).at(-1);
  const sql = readFileSync(dir + ultima, "utf8");
  const lista = /v_off <@ array\[([^\]]+)\]/.exec(sql)[1];
  for (const k of KINDS_EQUIPE) assert.ok(lista.includes(`'${k}'`), `${k} fora da lista em ${ultima}`);
});
