import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Abas } from "@/components/ui/abas";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashMessage } from "@/components/vendors/flash";
import { canConcludeRipd, canFillRipd, canSeeRipd } from "@/lib/privacy/ripd";
import { ABAS_RIPD, acao, comQuem, esperaResposta, motivo, naAba, resultado, type AbaRipd, type Criterios, type LinhaRipd } from "@/lib/privacy/ripd-lista";
import { situacaoTriagem } from "@/lib/privacy/ropa-lista";
import { canSeeRopa } from "@/lib/privacy/ropa";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Triagens de RIPD" };

type Triagem = Criterios & {
  id: string;
  code: string;
  activity_id: string;
  activity_name: string;
  result: "alto_risco" | "sem_alto_risco";
  status: "rascunho" | "concluida";
  risk_id: string | null;
  created_at: string;
  returned_at: string | null;
  answered_at: string | null;
  superseded_by: string | null;
  concluded_at: string | null;
};
type Linha = { key: string; nome: string; codigo: string; href: string; l: LinhaRipd };

/**
 * Triagens de RIPD, página 24 do desenho (UX-17g4): abas Para concluir, Alto risco e Todas;
 * colunas Resultado, Motivo e Com quem; um botão por linha. Operação viva sem nenhuma triagem
 * entra em "Para concluir" (mesma conta do PRIV-02), só para quem lê o ROPA.
 */
export default async function RipdPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const pode = { preencher: canFillRipd(role), concluir: canConcludeRipd(role) };
  const leRopa = canSeeRopa(role);
  const [{ data: tri }, { data: ops }] = await Promise.all([
    canSeeRipd(role)
      ? supabase
          .from("ripd_screenings")
          .select(
            "id, code, activity_id, activity_name, result, status, risk_id, created_at, returned_at, answered_at, superseded_by, concluded_at, g_large_scale, g_significant_effect, s_new_technology, s_public_monitoring, s_automated_decision, s_sensitive_or_vulnerable",
          )
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    canSeeRipd(role) && leRopa
      ? supabase.from("processing_activities").select("id, code, name, material_changed_at, material_change").neq("status", "encerrada").order("code")
      : Promise.resolve({ data: [] }),
  ]);
  const triagens = (tri ?? []) as Triagem[];
  const codigoDe = new Map(triagens.map((t) => [t.id, t.code]));
  const porOperacao = (id: string) => triagens.filter((t) => t.activity_id === id);
  const linhas: Linha[] = [
    ...((ops ?? []) as { id: string; code: string; name: string; material_changed_at: string | null; material_change: string | null }[])
      .map((o) => ({ ...o, situacao: situacaoTriagem(o.material_changed_at, porOperacao(o.id)) }))
      .filter((o) => o.situacao === "nenhuma" || o.situacao === "mudou")
      .map((o) => ({
        key: o.id,
        nome: o.name,
        codigo: o.code,
        href: `/painel/privacidade/ropa/${o.id}${pode.preencher ? "?triagem=1#ripd" : ""}`,
        l: { tipo: "sem_triagem", mudou: o.situacao === "mudou" ? (o.material_change ?? "dados da operação") : null } as LinhaRipd,
      })),
    ...triagens.map((t) => ({ key: t.id, nome: t.activity_name, codigo: t.code, href: `/painel/privacidade/ripd/${t.id}`, l: { tipo: "triagem", ...t, devolvida: esperaResposta(t), trocadaPor: t.superseded_by ? (codigoDe.get(t.superseded_by) ?? "outra") : null } as LinhaRipd })),
  ];
  // Ordem do desenho: primeiro o que está em rascunho, depois o que nem começou, por último o concluído.
  const peso = (l: LinhaRipd) => (l.tipo === "sem_triagem" ? 1 : l.status === "rascunho" ? 0 : 2);
  linhas.sort((x, y) => peso(x.l) - peso(y.l));
  const inicial = ABAS_RIPD.some((a) => a.id === sp.aba) ? (sp.aba as AbaRipd) : "concluir";
  const daAba = (aba: AbaRipd) => linhas.filter((x) => naAba(aba, x.l));

  const tabela = (lista: Linha[], vazio: string) =>
    lista.length === 0 ? (
      <EmptyState title={vazio} />
    ) : (
      <table className="w-full text-sm">
        <caption className="sr-only">Triagens de RIPD</caption>
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Operação</th>
            <th scope="col" className="py-2 pr-3 font-medium">Resultado</th>
            <th scope="col" className="py-2 pr-3 font-medium">Motivo</th>
            <th scope="col" className="py-2 pr-3 font-medium">Com quem</th>
            <th scope="col" className="py-2 font-medium"><span className="sr-only">Ação</span></th>
          </tr>
        </thead>
        <tbody>
          {lista.map((x) => {
            const r = resultado(x.l);
            const a = acao(x.l, pode);
            return (
              <tr key={x.key} className="border-b align-top last:border-0">
                <td className="py-3 pr-3">
                  <Link href={x.href} className="font-medium hover:underline">{x.nome}</Link>
                  <p className="text-xs text-muted-foreground">{x.codigo}</p>
                </td>
                <td className={r.forte ? "py-3 pr-3 font-semibold" : "py-3 pr-3"}>{r.texto}</td>
                <td className="py-3 pr-3">{motivo(x.l)}</td>
                <td className="py-3 pr-3">{comQuem(x.l, pode)}</td>
                <td className="py-3 text-right">
                  {/* <a> e não Link: "?triagem=1#ripd" precisa abrir o quadro da triagem na ficha (UX-17g2). */}
                  <a
                    href={x.href}
                    className={buttonVariants({ variant: a.primario ? "default" : "outline", size: "sm" })}
                    aria-label={`${a.rotulo}: ${x.nome}`}
                  >
                    {a.rotulo}
                  </a>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );

  const vazio: Record<AbaRipd, string> = {
    concluir: "Nada para concluir: toda operação em uso ou planejada tem triagem concluída.",
    alto: "Nenhuma triagem de alto risco.",
    todas: "Nenhuma triagem registrada.",
  };

  return (
    <AppShell active="/painel/privacidade/ripd" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Triagens de RIPD" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Triagens de RIPD</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Verificam se uma operação é de alto risco para as pessoas (Resolução CD/ANPD nº 2/2022, art. 4º): um critério geral e um específico.
              O Encarregado conclui com parecer; alto risco abre um risco no registro.
            </p>
          </div>
          {pode.preencher && leRopa && (
            <Link href="/painel/privacidade/ropa" className={buttonVariants()} aria-label="Nova triagem: escolha a operação no ROPA">
              <Plus className="size-4" aria-hidden="true" /> Nova triagem
            </Link>
          )}
        </div>
        <FlashMessage ok={sp.ok} />
        {!canSeeRipd(role) ? (
          <Card className="p-5 text-sm">Seu papel não lê as triagens de RIPD.</Card>
        ) : (
          <Abas
            label="Triagens de RIPD"
            inicial={inicial}
            abas={ABAS_RIPD.map((a) => ({ id: a.id, label: `${a.label} (${daAba(a.id).length})` }))}
            paineis={Object.fromEntries(
              ABAS_RIPD.map((a) => [a.id, <Card key={a.id} className="rola-x relative overflow-x-auto p-5">{tabela(daAba(a.id), vazio[a.id])}</Card>]),
            )}
          />
        )}
      </div>
    </AppShell>
  );
}
