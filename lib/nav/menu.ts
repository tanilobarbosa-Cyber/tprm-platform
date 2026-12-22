/**
 * Menu do painel num arquivo só (UX-0, item 7 aprovado por Tanilo em 21/12/2026).
 *
 * Grupos por módulo: Terceiros é o módulo e fornecedor é o cadastro. Os endereços das páginas não mudam.
 * Item de tela que ainda não existe não entra (sem "em breve"). O título de cada tela (h1, aba do navegador
 * e último passo da trilha de navegação) é igual ao nome no menu; o teste tests/menu-titulos.test.mjs confere.
 *
 * Menu é só atalho: cada página confere sessão, MFA e papel no servidor, e o banco filtra os dados.
 * Esconder um item aqui nunca é o controle de acesso. Sem import, para o teste ler direto no Node.
 */

/** Quem vê o item. Os papéis de cada chave ficam em lib/rbac.ts e lib/privacy (o menu resolve). */
export type MenuAccess = "todos" | "admin" | "config" | "ropa" | "ripd" | "trilha";

/** Cor do módulo no título do grupo (tokens --module-* de app/globals.css). Nunca cor de nível de risco. */
export type MenuModule = "vendors" | "privacy" | "risk";

export type MenuItem = { href: string; label: string; access: MenuAccess };
export type MenuGroup = { title?: string; module?: MenuModule; items: MenuItem[] };

export const MENU: MenuGroup[] = [
  {
    items: [
      { href: "/painel", label: "Início", access: "todos" },
      { href: "/painel/indicadores", label: "Indicadores", access: "todos" },
    ],
  },
  {
    title: "Terceiros (TPRM)",
    module: "vendors",
    items: [
      { href: "/painel/solicitacoes", label: "Solicitações", access: "todos" },
      { href: "/painel/fornecedores", label: "Fornecedores", access: "todos" },
      { href: "/painel/avaliacoes", label: "Avaliações", access: "todos" },
      { href: "/painel/questionarios", label: "Questionários", access: "config" },
      { href: "/painel/achados", label: "Achados e planos", access: "todos" },
      { href: "/painel/decisoes", label: "Decisões", access: "todos" },
    ],
  },
  {
    title: "Privacidade (LGPD)",
    module: "privacy",
    items: [
      { href: "/painel/privacidade/ropa", label: "Operações (ROPA)", access: "ropa" },
      { href: "/painel/privacidade/ripd", label: "Triagens de RIPD", access: "ripd" },
    ],
  },
  {
    title: "Riscos",
    module: "risk",
    items: [
      { href: "/painel/riscos", label: "Registro de riscos", access: "todos" },
      { href: "/painel/riscos/aceites", label: "Aceites de risco", access: "todos" },
      { href: "/painel/riscos/apetite", label: "Apetite de risco", access: "todos" },
    ],
  },
  {
    title: "Governança",
    items: [
      { href: "/painel/biblioteca", label: "Biblioteca de controles", access: "config" },
      { href: "/painel/modelo-scorecard", label: "Modelo do scorecard", access: "config" },
      { href: "/painel/trilha", label: "Trilha de auditoria", access: "trilha" },
    ],
  },
  {
    title: "Administração",
    items: [
      { href: "/painel/areas", label: "Áreas e pessoas", access: "config" },
      { href: "/painel/visitantes", label: "Visitantes da demo", access: "admin" },
    ],
  },
];

/** Nome do menu para um endereço (usado em títulos e na trilha de navegação). */
export function menuLabel(href: string): string {
  for (const g of MENU) for (const i of g.items) if (i.href === href) return i.label;
  throw new Error(`Endereço fora do menu: ${href}`);
}
