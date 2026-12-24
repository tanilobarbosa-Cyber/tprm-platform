/** Tema do teste: o app não segue mais o aparelho sem escolha, então a escolha vai no localStorage. */
export const usarTema = (ctx, scheme) => ctx.addInitScript((t) => localStorage.setItem("tema", t), scheme === "dark" ? "escuro" : "claro");

/**
 * Percorre o tour do visitante a partir da Início e chama aoParar(nome) em cada parada e no fim.
 * Falha se o caso da demo não carregou, se o destaque não existe ou se a barra cobre o destaque.
 */
export async function percorrerTour(page, base, aoParar) {
  await page.goto(base + "/painel");
  await page.getByRole("button", { name: "Eu aprovaria" }).click();
  for (let i = 1; i <= 6; i++) {
    await page.getByText(`Parada ${i} de 6`).waitFor();
    await page.locator("[data-tour-active]").first().waitFor({ timeout: 10000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(600); // rolagem suave
    const topo = await page.evaluate(() => {
      const alvo = document.querySelector("[data-tour-active]").getBoundingClientRect().top;
      return { alvo, barra: document.querySelector("section[aria-labelledby=tour-title]").getBoundingClientRect().top };
    });
    if (topo.alvo < 0 || topo.alvo > topo.barra - 40) throw new Error(`Tour, parada ${i}: destaque fora da vista (${JSON.stringify(topo)})`);
    await aoParar(`tour, parada ${i}`);
    await page.getByRole("button", { name: i === 6 ? "Ver o resultado" : "Próximo" }).click();
  }
  await page.getByRole("heading", { name: "O cálculo discordou de você" }).waitFor();
  await aoParar("tour, fim");
}
