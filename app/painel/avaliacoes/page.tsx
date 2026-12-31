import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { ClipboardList, Download, Send } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Abas } from "@/components/ui/abas";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { FiltrosAuto } from "@/components/vendors/filtros-auto";
import { requireStaff } from "@/lib/vendors/session";
import { dia, hojeISO } from "@/lib/datas";
import { ASSESSMENT_STATUS, ASSESSMENT_STATUS_CLASS, ROLE_LABEL } from "@/lib/vendors/labels";
import { carregarAvaliacoes, type LinhaAvaliacao } from "@/lib/avaliacoes/carregar";
import { ABAS_AVALIACAO, abaInicialAvaliacao, acaoDaLinha, type AbaAvaliacao } from "@/lib/avaliacoes/lista";
import { cn } from "@/lib/utils";
import { plural } from "@/lib/plural";
import { LogoutButton } from "../LogoutButton";
import { remindAssessment, sendAssessment } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Avaliações" };

/**
 * Avaliações (UX-17c, página 17 do desenho): primeiro o que espera por você.
 * Abas Com você, Com o fornecedor, Concluídas e Canceladas; filtros que aplicam sozinhos;
 * progresso em número; "Cobrar" é um clique, com registro (migração 089).
 */
export default async function AvaliacoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";
  const hoje = hojeISO();
  const filtros = { q: sp.q, tier: sp.tier, questionario: sp.questionario, prazo: sp.prazo };
  const { filtradas, questionarios } = await carregarAvaliacoes(supabase, filtros, hoje);
  const inicial = abaInicialAvaliacao(sp.aba);
  const daAba = (a: AbaAvaliacao) => filtradas.filter((r) => r.aba === a);
  const csv = new URLSearchParams(Object.entries(filtros).filter((e): e is [string, string] => !!e[1])).toString();

  const subLinha = (r: LinhaAvaliacao) => {
    const partes = [r.tier ? `Tier ${r.tier}` : "Sem tier"];
    if (r.aba === "fornecedor") partes.push(r.first_opened_at ? `abriu em ${dia(r.first_opened_at)}` : "ainda não abriu");
    if (r.aba === "comigo" && r.submitted_at) partes.push(`respondeu em ${dia(r.submitted_at)}`);
    if (r.reminded_at && r.aba === "fornecedor") partes.push(`cobrado em ${dia(r.reminded_at)}`);
    return partes.join(", ");
  };

  const prazo = (r: LinhaAvaliacao) => {
    if (r.eff === "vencido") {
      const atraso = Math.round((Date.parse(hoje) - Date.parse(r.due_date)) / 86_400_000);
      return (
        <span className="font-medium text-destructive">
          {dia(r.due_date)}
          <span className="block text-xs">{plural(atraso, "dia", "dias")} de atraso</span>
        </span>
      );
    }
    return dia(r.due_date);
  };

  const acao = (r: LinhaAvaliacao) => {
    const a = acaoDaLinha(r.eff, !!r.first_opened_at, staff);
    const sr = <span className="sr-only"> {r.fornecedor}</span>;
    // Um lembrete por dia (089): depois de cobrar, a linha mostra o fato em vez de um botão que daria erro.
    if (a.tipo === "cobrar" && r.reminded_at && hojeISO(new Date(r.reminded_at)) === hoje)
      return <span className="whitespace-nowrap text-xs text-muted-foreground">Cobrado hoje</span>;
    if (a.tipo === "cobrar")
      return (
        <ActionForm action={remindAssessment.bind(null, r.id)}>
          <Button type="submit" variant="outline" size="sm">Cobrar{sr}</Button>
        </ActionForm>
      );
    if (a.tipo === "reenviar")
      return (
        <ActionForm action={sendAssessment.bind(null, r.id)}>
          <Button type="submit" variant="outline" size="sm">Reenviar{sr}</Button>
        </ActionForm>
      );
    return (
      <Link
        href={`/painel/avaliacoes/${r.id}`}
        className={cn(
          "inline-flex h-9 items-center whitespace-nowrap rounded-md border px-3 text-sm font-medium",
          a.destaque ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "hover:bg-muted",
        )}
      >
        {a.label}
        {sr}
      </Link>
    );
  };

  const tabela = (aba: AbaAvaliacao, titulo: string, linhas: LinhaAvaliacao[]) => (
    <Card className="rola-x relative overflow-x-auto p-4">
      <table className="w-full text-sm">
        <caption className="sr-only">{titulo}</caption>
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Fornecedor</th>
            <th scope="col" className="py-2 pr-3 font-medium">Questionário</th>
            <th scope="col" className="py-2 pr-3 font-medium">Respondido</th>
            <th scope="col" className="py-2 pr-3 font-medium">Prazo</th>
            <th scope="col" className="py-2 font-medium"><span className="sr-only">Ação</span></th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((r) => (
            <tr key={r.id} className="border-b align-middle last:border-0">
              <td className="py-3 pr-3">
                <Link href={`/painel/avaliacoes/${r.id}`} className="font-medium text-foreground underline-offset-2 hover:underline">
                  {r.fornecedor}
                </Link>
                <span className="block text-xs text-muted-foreground">{subLinha(r)}</span>
                {aba === "comigo" && r.eff === "rascunho" && (
                  <span className={cn("mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium", ASSESSMENT_STATUS_CLASS[r.eff])}>
                    {ASSESSMENT_STATUS[r.eff]}
                  </span>
                )}
              </td>
              <td className="py-3 pr-3">{r.questionario}</td>
              <td className="whitespace-nowrap py-3 pr-3 tabular-nums">
                {r.respondidas} de {r.total}
              </td>
              <td className="whitespace-nowrap py-3 pr-3 tabular-nums">{prazo(r)}</td>
              <td className="py-3 text-right">{acao(r)}</td>
            </tr>
          ))}
          {linhas.length === 0 && (
            <tr>
              <EmptyState
                as="td"
                colSpan={5}
                icon={ClipboardList}
                title={aba === "comigo" ? "Nada esperando você" : "Nenhum questionário aqui"}
                description={
                  aba === "comigo"
                    ? "Quando um fornecedor responder, o questionário aparece aqui para revisar."
                    : "Mude os filtros ou abra outra aba."
                }
              />
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );

  const paineis: Record<string, ReactNode> = Object.fromEntries(
    ABAS_AVALIACAO.map((a) => [a.id, tabela(a.id, a.label, daAba(a.id))]),
  );

  return (
    <AppShell active="/painel/avaliacoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Avaliações" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Avaliações</h1>
            <p className="mt-1 text-sm text-muted-foreground">Questionários enviados, prazos e respostas.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`/painel/avaliacoes/csv${csv ? `?${csv}` : ""}`}
              className="inline-flex h-10 items-center gap-2 rounded-md border bg-background px-4 text-sm font-medium hover:bg-muted"
            >
              <Download className="size-4" aria-hidden />
              Exportar CSV
            </a>
            {staff && (
              <Link
                href="/painel/questionarios"
                className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Send className="size-4" aria-hidden />
                Enviar questionário
              </Link>
            )}
          </div>
        </div>

        <FlashMessage ok={sp.ok} />

        <FiltrosAuto label="Filtrar avaliações" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <input type="hidden" name="aba" defaultValue={sp.aba ?? ""} />
          <div>
            <label htmlFor="q" className="text-sm font-medium">Buscar</label>
            <Input id="q" name="q" type="search" placeholder="Nome do fornecedor" defaultValue={sp.q ?? ""} />
          </div>
          <div>
            <label htmlFor="tier" className="text-sm font-medium">Tier</label>
            <Select id="tier" name="tier" defaultValue={sp.tier ?? ""}>
              <option value="">Todos</option>
              <option value="1">Tier 1</option>
              <option value="2">Tier 2</option>
              <option value="3">Tier 3</option>
            </Select>
          </div>
          <div>
            <label htmlFor="questionario" className="text-sm font-medium">Questionário</label>
            <Select id="questionario" name="questionario" defaultValue={sp.questionario ?? ""}>
              <option value="">Todos</option>
              {questionarios.map((q) => (
                <option key={q.id} value={q.id}>{q.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="prazo" className="text-sm font-medium">Prazo</label>
            <Select id="prazo" name="prazo" defaultValue={sp.prazo ?? ""}>
              <option value="">Qualquer</option>
              <option value="vencido">Vencido</option>
              <option value="7">Nos próximos 7 dias</option>
              <option value="30">Nos próximos 30 dias</option>
            </Select>
          </div>
        </FiltrosAuto>
        <p role="status" className="sr-only">
          {plural(filtradas.length, "questionário", "questionários")} com estes filtros
        </p>

        {/* key: depois de cobrar, a ação volta para a aba do fornecedor; sem remontar, a aba aberta não mudaria. */}
        <Abas
          key={`${sp.aba ?? ""}-${sp.ok ?? ""}`}
          label="Avaliações"
          inicial={inicial}
          abas={ABAS_AVALIACAO.map((a) => ({ id: a.id, label: a.label, count: daAba(a.id).length }))}
          paineis={paineis}
        />
      </div>
    </AppShell>
  );
}
