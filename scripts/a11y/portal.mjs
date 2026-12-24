// Entrada do contato do fornecedor nos testes locais (UX-17i1). O portal entra com código por e-mail; aqui a
// sessão vem da senha sintética do Supabase LOCAL e vai no mesmo cookie que o app usa. Nunca fora de 127.0.0.1.
export const CONTATO = "contato@example.com";

export async function entrarNoPortal(ctx, state, base) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(state.url ?? "")) throw new Error("Portal só no Supabase local.");
  const r = await fetch(`${state.url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: state.anon, "Content-Type": "application/json" },
    body: JSON.stringify({ email: CONTATO, password: state.password }),
  });
  if (!r.ok) throw new Error(`Login do contato: ${r.status}`);
  const valor = "base64-" + Buffer.from(JSON.stringify(await r.json())).toString("base64url");
  const nome = `sb-${new URL(state.url).hostname.split(".")[0]}-auth-token`;
  // Mesmo corte do @supabase/ssr: acima de 3180 caracteres o cookie vai em partes .0, .1...
  const partes = valor.length <= 3180 ? [[nome, valor]] : valor.match(/.{1,3180}/g).map((v, i) => [`${nome}.${i}`, v]);
  await ctx.addCookies(partes.map(([name, value]) => ({ name, value, url: base })));
}

/** Início, uma correção e o questionário aberto, pelos links que a própria tela oferece. */
export async function telasDoPortal(page, base) {
  await page.goto(base + "/fornecedor");
  const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
  const telas = ["/fornecedor", hrefs.find((h) => h?.startsWith("/fornecedor/acao/")), hrefs.find((h) => h?.startsWith("/fornecedor/questionario/"))];
  if (telas.some((t) => !t)) throw new Error("Portal sem correção ou sem questionário aberto: rode scripts/a11y/portal.sql.");
  return telas;
}
