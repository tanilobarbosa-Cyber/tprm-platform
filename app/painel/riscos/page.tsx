import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Abas } from "@/components/ui/abas";
import { Card } from "@/components/ui/card";
import { LogoutButton } from "../LogoutButton";
import { requireStaff } from "@/lib/vendors/session";
import {
  LEVEL_LABEL,
  RISK_CATEGORIES,
  RISK_SOURCES,
  ROLE_LABEL,
  type RiskLevel,
} from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { dia, hojeISO } from "@/lib/datas";
import { ABAS_RISCOS, aceiteCaducou, naAba, proximoPasso, resumo, textoResposta, type AbaRiscos } from "@/lib/riscos/lista";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Registro de riscos" };

type Row = {
  id: string;
  source: keyof typeof RISK_SOURCES;
  source_ref: string | null;
  vendor_id: string | null;
  vendor_name: string | null;
  vendor_is_critical: boolean | null;
  title: string;
  category: keyof typeof RISK_CATEGORIES;
  inherent_score: number;
  residual_score: number;
  residual_level: RiskLevel;
  status: "aberto" | "em_tratamento" | "aceito" | "encerrado";
  response: "tratar" | "aceitar" | "evitar" | "transferir";
  risk_owner_id: string | null;
  due_date: string | null;
  next_review_at: string | null;
  is_demo: boolean;
  acceptance_status: "pendente" | "aprovado" | null;
  acceptance_valid_until: string | null;
  last_closed_acceptance_status: "vencido" | "invalidado" | null;
  appetite: number | null;
  above_appetite: boolean;
};

export default async function RiscosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();

  // Read-only view (security_invoker): the same RLS as the risk table applies.
  const query = supabase
    .from("risk_register")
    .select(
      "id, source, source_ref, vendor_id, vendor_name, vendor_is_critical, title, category, inherent_score, residual_score, residual_level, response, status, risk_owner_id, due_date, next_review_at, is_demo, acceptance_status, acceptance_valid_until, last_closed_acceptance_status, appetite, above_appetite",
    )
    .order("residual_score", { ascending: false })
    .order("title");

  const { data, error } = await query;
  if (error) console.error("[risks] register", error.message);
  const rows = (data ?? []) as Row[];

  const { data: memberData } = await supabase.rpc("list_members");
  const members = (memberData ?? []) as { user_id: string; display_name: string }[];
  const ownerName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name;

  const hoje = hojeISO();
  const abertos = rows.filter((r) => r.status !== "encerrado");
  const semDono = abertos.filter((r) => !r.risk_owner_id).length;
  const revisaoVencida = abertos.filter((r) => r.next_review_at && r.next_review_at.slice(0, 10) < hoje).length;
  const caducados = abertos.filter((r) => aceiteCaducou(r, hoje)).length;
  const alertas = [
    semDono > 0 && `${semDono} sem dono`,
    revisaoVencida > 0 && `${revisaoVencida} com revisão vencida`,
    caducados > 0 && `${caducados} com aceite vencido ou invalidado`,
  ].filter(Boolean) as string[];
  const inicial = ABAS_RISCOS.some((a) => a.id === sp.aba) ? (sp.aba as AbaRiscos) : sp.apetite === "acima" ? "acima" : "abertos";
  const daAba = (aba: AbaRiscos) => rows.filter((r) => naAba(aba, r, hoje));
  const vazio: Record<AbaRiscos, string> = {
    abertos: "Nenhum risco aberto.",
    acima: "Nenhum risco acima do apetite.",
    aceites: "Nenhum aceite vence nos próximos 30 dias.",
    encerrados: "Nenhum risco encerrado.",
  };

  const tabela = (lista: Row[], vazioTexto: string) =>
    lista.length === 0 ? (
      <EmptyState icon={ShieldCheck} title={vazioTexto} />
    ) : (
      <table className="w-full text-sm">
        <caption className="sr-only">Registro de riscos</caption>
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Risco</th>
            <th scope="col" className="py-2 pr-3 font-medium">Origem</th>
            <th scope="col" className="py-2 pr-3 font-medium">Residual</th>
            <th scope="col" className="py-2 pr-3 font-medium">Resposta</th>
            <th scope="col" className="py-2 font-medium">Próximo passo</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((r) => {
            const resp = textoResposta(r, hoje, dia);
            const passo = proximoPasso(r, hoje);
            const dono = r.risk_owner_id ? ownerName(r.risk_owner_id) : null;
            return (
              <tr key={r.id} className="border-b align-top last:border-0">
                <td className="py-3 pr-3">
                  {/* UX-11: o título abre a ficha do risco; o fornecedor, a ficha dele. */}
                  <Link href={`/painel/riscos/${r.id}`} className="font-medium hover:underline">
                    {r.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {r.vendor_id && r.vendor_name ? (
                      <Link href={`/painel/fornecedores/${r.vendor_id}?aba=riscos`} className="underline-offset-2 hover:underline">
                        {r.vendor_name}
                      </Link>
                    ) : (
                      (r.vendor_name ?? r.source_ref ?? RISK_CATEGORIES[r.category] ?? r.category)
                    )}
                    {r.vendor_is_critical && ", crítico"}
                    {dono ? ` · Dono: ${dono}` : r.risk_owner_id ? "" : " · Sem dono"}
                    {r.is_demo && <Badge variant="outline" className="ml-2 align-middle text-[10px]">demo</Badge>}
                  </p>
                </td>
                <td className="py-3 pr-3">
                  <span className={cn("whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium", ORIGEM_CLASS[r.source] ?? "bg-muted text-muted-foreground")}>
                    {ORIGEM_CURTA[r.source] ?? RISK_SOURCES[r.source] ?? r.source}
                  </span>
                </td>
                <td className="whitespace-nowrap py-3 pr-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={cn("size-2.5 rounded-sm", DOT_CLASS[r.residual_level])} />
                    <span className={cn("text-xs font-medium", TEXT_CLASS[r.residual_level])}>{LEVEL_LABEL[r.residual_level]}</span>
                    <span className="tabular-nums">{r.residual_score}</span>
                  </span>
                  {r.above_appetite && <span className="mt-1 block text-xs font-medium text-destructive">acima do apetite ({r.appetite})</span>}
                </td>
                <td className={cn("py-3 pr-3", resp.alerta && "font-semibold")}>{resp.texto}</td>
                <td className="py-3">
                  <Link
                    href={`/painel/riscos/${r.id}`}
                    className={buttonVariants({ variant: passo.destaque ? "default" : "outline", size: "sm" })}
                    aria-label={`${passo.label}: ${r.title}`}
                  >
                    {passo.label}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );

  return (
    <AppShell active="/painel/riscos" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Registro de riscos" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Registro de riscos</h1>
            <p className="mt-1 text-sm text-muted-foreground">Riscos vindos de Terceiros e de Privacidade, em um só lugar.</p>
          </div>
          <a href="/painel/riscos/csv" className={buttonVariants({ variant: "outline" })}>
            Exportar CSV
          </a>
        </div>

        {/* Pedido do Tanilo (22/12): o total acima da tabela. */}
        <div data-tour="registro" className="space-y-4">
          <p className="text-sm">
            <span className="font-semibold">{resumo(rows)}</span>
            {alertas.length > 0 && <span className="text-muted-foreground">. {alertas.join(", ")}.</span>}
          </p>

        <Abas
          label="Riscos"
          inicial={inicial}
          abas={ABAS_RISCOS.map((a) => ({ id: a.id, label: a.label, count: daAba(a.id).length }))}
          paineis={Object.fromEntries(
            ABAS_RISCOS.map((a) => [
              a.id,
              <Card key={a.id} className="rola-x relative overflow-x-auto p-5">
                {tabela(daAba(a.id), vazio[a.id])}
              </Card>,
            ]),
          )}
        />
        </div>
      </div>
    </AppShell>
  );
}

const ORIGEM_CURTA: Record<string, string> = { tprm: "Terceiros", privacidade: "Privacidade", manual: "Manual" };
const ORIGEM_CLASS: Record<string, string> = {
  tprm: "bg-module-vendors/10 text-module-vendors",
  privacidade: "bg-module-privacy/10 text-module-privacy",
};
const DOT_CLASS: Record<RiskLevel, string> = {
  baixo: "bg-risk-baixo",
  medio: "bg-risk-moderado",
  alto: "bg-risk-alto",
  critico: "bg-risk-critico",
};
const TEXT_CLASS: Record<RiskLevel, string> = {
  baixo: "text-risk-baixo-text",
  medio: "text-risk-moderado-text",
  alto: "text-risk-alto-text",
  critico: "text-risk-critico-text",
};
