import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { RopaNoAccess } from "@/components/privacy/ropa-no-access";
import { Abas } from "@/components/ui/abas";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashMessage } from "@/components/vendors/flash";
import { LEGAL_BASES, ROPA_STATUS, canEditRopa, canSeeRopa } from "@/lib/privacy/ropa";
import { canFillRipd } from "@/lib/privacy/ripd";
import { carregarOperacoes, type LinhaRopa } from "@/lib/privacy/ropa-carregar";
import { ABAS_ROPA, acaoDaLinha, naAba, textoRevisao, type AbaRopa } from "@/lib/privacy/ropa-lista";
import { dia, hojeISO } from "@/lib/datas";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Operações (ROPA)" };

/**
 * Operações (ROPA), página 21 do desenho (UX-17g): abas Todas, Para revisar e Com dado sensível;
 * coluna Revisão com a revisão anual (PRIV-07) e a triagem que falta (PRIV-02); um botão por linha.
 */
export default async function RopaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const shell = { name, role: role ? ROLE_LABEL[role] : "sem papel" };
  const rows = canSeeRopa(role) ? await carregarOperacoes(supabase, role) : [];
  const hoje = hojeISO();
  const pode = { editar: canEditRopa(role), triagem: canFillRipd(role) };
  const inicial = ABAS_ROPA.some((a) => a.id === sp.aba) ? (sp.aba as AbaRopa) : "todas";
  const daAba = (aba: AbaRopa) => rows.filter((r) => naAba(aba, r, hoje));

  const tabela = (lista: LinhaRopa[], vazio: string) =>
    lista.length === 0 ? (
      <EmptyState title={vazio} />
    ) : (
      <table className="w-full text-sm">
        <caption className="sr-only">Operações de tratamento</caption>
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Operação</th>
            <th scope="col" className="py-2 pr-3 font-medium">Base legal</th>
            <th scope="col" className="py-2 pr-3 font-medium">Terceiros</th>
            <th scope="col" className="py-2 pr-3 font-medium">Revisão</th>
            <th scope="col" className="py-2 font-medium"><span className="sr-only">Ação</span></th>
          </tr>
        </thead>
        <tbody>
          {lista.map((r) => {
            const rev = textoRevisao(r, hoje, dia);
            const acao = acaoDaLinha(r, hoje, pode);
            return (
              <tr key={r.id} className="border-b align-top last:border-0">
                <td className="py-3 pr-3">
                  <Link href={`/painel/privacidade/ropa/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                  <p className="text-xs text-muted-foreground">
                    {r.code}
                    {r.area ? `, ${r.area}` : ""}
                  </p>
                  {(r.has_sensitive || r.has_children || r.international_transfer || r.status === "planejada" || r.status === "encerrada") && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {(r.status === "planejada" || r.status === "encerrada") && <Badge variant="outline">{ROPA_STATUS[r.status]}</Badge>}
                      {r.has_sensitive && <Badge variant="warning">Sensível</Badge>}
                      {r.has_children && <Badge variant="warning">Criança</Badge>}
                      {r.international_transfer && <Badge variant="outline">Transferência</Badge>}
                    </div>
                  )}
                </td>
                <td className="py-3 pr-3">{LEGAL_BASES[r.legal_basis]?.split(" (")[0] ?? r.legal_basis}</td>
                <td className="py-3 pr-3">
                  {r.terceiros.length === 0 ? (
                    <span className="text-muted-foreground">Nenhum</span>
                  ) : (
                    <ul>
                      {r.terceiros.map((t) => (
                        <li key={t.vendor_id}>
                          <Link href={`/painel/fornecedores/${t.vendor_id}#tratamento`} className="inline-block min-h-6 hover:underline">{t.name}</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className={rev.alerta ? "py-3 pr-3 font-semibold" : "py-3 pr-3"}>{rev.texto}</td>
                <td className="py-3 text-right">
                  <Link
                    href={`/painel/privacidade/ropa/${r.id}${acao.ancora}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                    aria-label={`${acao.rotulo}: ${r.name}`}
                  >
                    {acao.rotulo}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );

  const vazio: Record<AbaRopa, string> = {
    todas: "Nenhuma operação registrada.",
    revisar: "Nenhuma operação com a revisão vencida ou a transferência por definir.",
    sensivel: "Nenhuma operação com dado sensível ou de criança.",
  };

  return (
    <AppShell active="/painel/privacidade/ropa" user={shell} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Operações (ROPA)" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Operações (ROPA)</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              O que a empresa faz com dados pessoais, por área (LGPD art. 37). Cada operação é revisada uma vez por ano. Nada é
              apagado: a operação é encerrada e tudo fica na trilha.
            </p>
          </div>
          {canSeeRopa(role) && (
            <div className="flex flex-wrap gap-2">
              <a href="/painel/privacidade/ropa/csv" className={buttonVariants({ variant: "outline" })}>
                Exportar CSV
              </a>
              {pode.editar && (
                <Link href="/painel/privacidade/ropa/nova" className={buttonVariants()}>
                  <Plus className="size-4" aria-hidden="true" /> Nova operação
                </Link>
              )}
            </div>
          )}
        </div>

        <FlashMessage ok={sp.ok} />

        {!canSeeRopa(role) ? (
          <RopaNoAccess />
        ) : (
          <>
            {role === "risk_owner" && <p className="text-sm text-muted-foreground">Você vê só as operações da sua área.</p>}
            <Abas
              label="Operações"
              inicial={inicial}
              abas={ABAS_ROPA.map((a) => ({ id: a.id, label: a.label, count: daAba(a.id).length }))}
              paineis={Object.fromEntries(
                ABAS_ROPA.map((a) => [
                  a.id,
                  <Card key={a.id} className="rola-x relative overflow-x-auto p-5">
                    {tabela(daAba(a.id), vazio[a.id])}
                  </Card>,
                ]),
              )}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
