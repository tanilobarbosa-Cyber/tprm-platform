/**
 * Início do visitante (UX-17i2, página 50): os números da linha e "O que aconteceu por último".
 * O visitante não lê a trilha de auditoria (audit_log é só de admin e auditor), e isso não muda aqui: os
 * acontecimentos saem das datas de tabelas que ele já lê, pela RLS da própria sessão.
 */
export type Acontecimento = { key: string; em: string; texto: string; fornecedor: string; href: string };
type Linha = Record<string, unknown>;

const nome = (v: unknown): string => ((Array.isArray(v) ? v[0] : v) as { name?: string } | null)?.name ?? "Fornecedor";

export function acontecimentos(d: { decisoes: Linha[]; respostas: Linha[]; enviadas: Linha[]; validadas: Linha[] }, max = 5): Acontecimento[] {
  const montar = (rows: Linha[], campo: string, texto: string, href: (r: Linha) => string): Acontecimento[] =>
    rows
      .filter((r) => typeof r[campo] === "string")
      .map((r) => ({ key: `${texto}-${r.id}`, em: String(r[campo]), texto, fornecedor: nome(r.vendors), href: href(r) }));
  return [
    ...montar(d.decisoes, "decided_at", "Decisão registrada", (r) => `/painel/fornecedores/${r.vendor_id}/decisoes/${r.id}`),
    ...montar(d.respostas, "submitted_at", "Respostas enviadas", (r) => `/painel/avaliacoes/${r.id}`),
    ...montar(d.enviadas, "submitted_at", "Evidência enviada", (r) => `/painel/fornecedores/${r.vendor_id}#plano`),
    ...montar(d.validadas, "validated_at", "Correção aprovada", (r) => `/painel/fornecedores/${r.vendor_id}#plano`),
  ]
    .sort((a, b) => Date.parse(b.em) - Date.parse(a.em) || a.fornecedor.localeCompare(b.fornecedor, "pt-BR"))
    .slice(0, max);
}
