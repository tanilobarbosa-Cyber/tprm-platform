import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { requireStaff } from "@/lib/vendors/session";
import { CELL_CLASS, LEVEL_CLASS, LEVEL_LABEL, RESPONSES, RISK_CATEGORIES, RISK_SOURCES, RISK_STATUS, ROLE_LABEL, riskLevel } from "@/lib/vendors/labels";
import { celulas, historico, RESPOSTA_EXPLICADA, situacaoApetite } from "@/lib/riscos/ficha";
import { canReadAuditLog } from "@/lib/rbac";
import { dia, hojeISO } from "@/lib/datas";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ficha do risco" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Risco = {
  id: string;
  vendor_id: string;
  title: string;
  category: keyof typeof RISK_CATEGORIES;
  source: keyof typeof RISK_SOURCES;
  likelihood: number;
  impact: number;
  inherent_score: number;
  residual_likelihood: number;
  residual_impact: number;
  residual_score: number;
  target_likelihood: number | null;
  target_impact: number | null;
  target_score: number | null;
  target_date: string | null;
  existing_controls: string | null;
  response: keyof typeof RESPONSES;
  status: keyof typeof RISK_STATUS;
  risk_owner_id: string | null;
  owner_name: string | null;
  due_date: string | null;
  next_review_at: string | null;
  created_at: string;
  created_by: string | null;
  last_reviewed_at: string | null;
  last_reviewed_by: string | null;
  last_review_note: string | null;
  closed_at: string | null;
  closed_by: string | null;
  closure_reason: string | null;
};

/**
 * Ficha do risco (UX-11, item 39; página 27 do desenho): um risco inteiro numa página, vindo do
 * Registro de riscos. Só leitura com a sessão da pessoa (RLS de vendor_risks, escopo 040); as
 * ações ficam na aba Riscos da ficha do fornecedor, que é para onde os botões levam.
 */
export default async function FichaRiscoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase, name, role } = await requireStaff();

  const { data } = await supabase
    .from("vendor_risks")
    .select(
      "id, vendor_id, title, category, source, likelihood, impact, inherent_score, residual_likelihood, residual_impact, residual_score, target_likelihood, target_impact, target_score, target_date, existing_controls, response, status, risk_owner_id, owner_name, due_date, next_review_at, created_at, created_by, last_reviewed_at, last_reviewed_by, last_review_note, closed_at, closed_by, closure_reason",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const r = data as Risco;

  const [{ data: reg }, { data: vendor }, { data: irmaos }, { data: aceites }, { data: revisoes }, { data: members }, { data: acoes }] = await Promise.all([
    supabase.from("risk_register").select("appetite, above_appetite").eq("id", id).maybeSingle(),
    supabase.from("vendors").select("name").eq("id", r.vendor_id).maybeSingle(),
    // Mesma ordem da aba Riscos da ficha do fornecedor, para o link cair no risco certo (#risco-N).
    supabase.from("vendor_risks").select("id").eq("vendor_id", r.vendor_id).order("residual_score", { ascending: false }).order("created_at"),
    supabase.from("risk_acceptances").select("status, created_at, decided_at, decided_by, requested_by, valid_until, closed_at").eq("risk_id", id),
    supabase.from("risk_review_requests").select("status, requested_at, requested_by, decided_at, decided_by, before_residual, res_likelihood, res_impact").eq("risk_id", id),
    supabase.rpc("list_members"),
    supabase.from("remediation_actions").select("id, status").eq("risk_id", id),
  ]);
  const nomes = new Map(((members ?? []) as { user_id: string; display_name: string; role: string }[]).map((m) => [m.user_id, m]));
  const quem = (uid: string | null) => {
    const m = uid ? nomes.get(uid) : undefined;
    return m ? `${m.display_name}${m.role && ROLE_LABEL[m.role as keyof typeof ROLE_LABEL] ? `, ${ROLE_LABEL[m.role as keyof typeof ROLE_LABEL]}` : ""}` : null;
  };
  const n = ((irmaos ?? []) as { id: string }[]).findIndex((x) => x.id === id) + 1;
  const fichaFornecedor = `/painel/fornecedores/${r.vendor_id}?aba=riscos#risco-${n}`;
  const planoUrl = `/painel/fornecedores/${r.vendor_id}?aba=achados#plano`;
  const equipe = role === "admin" || role === "analyst";
  const aberto = r.status !== "encerrado";
  // Revisão vencida é ponto de auditoria: o risco ficou sem a revisão periódica no prazo (achado da homologação da UX-11).
  const revisaoVencida = !!r.next_review_at && r.next_review_at.slice(0, 10) < hojeISO();
  const limite = (reg as { appetite: number | null } | null)?.appetite ?? null;
  const nivel = riskLevel(r.residual_score);
  const dono = quem(r.risk_owner_id)?.split(",")[0] ?? r.owner_name ?? "sem dono";
  const eventos = historico(r, (aceites ?? []) as never[], (revisoes ?? []) as never[], dia);
  const acoesAbertas = ((acoes ?? []) as { status: string }[]).filter((a) => a.status !== "concluida" && a.status !== "cancelada").length;

  return (
    <AppShell active="/painel/riscos" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <BackLink href="/painel/riscos" label="Voltar para o registro de riscos" />
            <Breadcrumbs items={[{ label: "Registro de riscos", href: "/painel/riscos" }, { label: r.title }]} />
            <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight">{r.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {/* Sem ponto duplo quando o nome termina em ponto (ex.: "S.A."). */}
              {`Origem: ${RISK_SOURCES[r.source] ?? r.source}, ${vendor?.name ?? "fornecedor"}`.replace(/\.$/, "")}. Dono: {dono}. {RISK_CATEGORIES[r.category]} · {RISK_STATUS[r.status]}.
            </p>
          </div>
          {equipe && aberto && (
            <div className="flex flex-wrap gap-2">
              <Link href={fichaFornecedor} className={buttonVariants({ variant: "outline" })}>
                Editar
              </Link>
              <Link href={fichaFornecedor} className={buttonVariants({ variant: "outline" })}>
                Encerrar risco
              </Link>
            </div>
          )}
        </div>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-lg font-semibold">Onde o risco está</h2>
            <div className="mt-4 grid grid-cols-[1.5rem_repeat(5,minmax(0,1fr))] gap-1.5" role="img" aria-label={`Matriz 5 por 5. Antes dos controles: probabilidade ${r.likelihood}, impacto ${r.impact}. Hoje: probabilidade ${r.residual_likelihood}, impacto ${r.residual_impact}.${r.target_score != null ? ` Alvo: probabilidade ${r.target_likelihood}, impacto ${r.target_impact}.` : ""}`}>
              {celulas(r).map((c) => (
                <Cel key={`${c.p}-${c.i}`} p={c.p} i={c.i} marcas={c.marcas} />
              ))}
              <span />
              {[1, 2, 3, 4, 5].map((i) => (
                <span key={i} className="pt-1 text-center text-xs text-muted-foreground" aria-hidden="true">
                  {i}
                </span>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Vertical: probabilidade. Horizontal: impacto.</p>
            <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              <Campo t="Antes dos controles" v={String(r.inherent_score)} />
              <Campo t="Hoje" v={`${r.residual_score}, ${LEVEL_LABEL[nivel]}`} />
              <Campo t="Alvo" v={r.target_score != null ? `${r.target_score}${r.target_date ? ` até ${dia(r.target_date)}` : ""}` : "Sem alvo"} />
            </dl>
            {r.existing_controls && (
              <p className="mt-3 border-t pt-3 text-sm">
                <span className="text-muted-foreground">Controles existentes: </span>
                {r.existing_controls}
              </p>
            )}
          </Card>

          <div className="space-y-5">
            <Card className="p-5">
              <h2 className="text-lg font-semibold">Resposta: {RESPONSES[r.response]?.toLowerCase() ?? r.response}</h2>
              <p className="mt-2 text-sm">{RESPOSTA_EXPLICADA[r.response]}</p>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <Campo t="Prazo" v={r.due_date ? dia(r.due_date) : "Sem prazo"} />
                <Campo t="Limite aceito" v={limite != null ? String(limite) : "–"} />
                <div>
                  <dt className="text-muted-foreground">Situação</dt>
                  <dd className="mt-0.5 font-medium">
                    {aberto ? situacaoApetite(r.residual_score, limite) : "Encerrado"}
                    <span className={cn("ml-2 rounded-full px-2 py-0.5 text-xs font-semibold", LEVEL_CLASS[nivel])}>{LEVEL_LABEL[nivel]}</span>
                  </dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={planoUrl} className={buttonVariants()}>
                  Ver plano de ação{acoesAbertas ? ` (${acoesAbertas})` : ""}
                </Link>
                {equipe && aberto && (
                  <Link href={fichaFornecedor} className={buttonVariants({ variant: "outline" })}>
                    Mudar resposta
                  </Link>
                )}
              </div>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground">Tratar, aceitar, transferir ou evitar: o que cada uma quer dizer</summary>
                <ul className="mt-2 space-y-1">
                  {Object.entries(RESPOSTA_EXPLICADA).map(([k, t]) => (
                    <li key={k}>{t}</li>
                  ))}
                </ul>
              </details>
              {r.next_review_at && aberto && (revisaoVencida ? (
                <Alert variant="warning" className="mt-3">
                  Revisão vencida desde {dia(r.next_review_at)}. Revise o risco para confirmar a nota e a resposta.
                </Alert>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">Revisar até {dia(r.next_review_at)}.</p>
              ))}
            </Card>

            <Card className="p-5">
              <h2 className="text-lg font-semibold">Histórico</h2>
              <ol className="mt-3 space-y-3">
                {eventos.slice(0, 4).map((e, k) => (
                  <li key={k}>
                    <p className="break-words font-medium">{e.titulo}</p>
                    <p className="text-xs text-muted-foreground">
                      {dia(e.quando)}
                      {quem(e.quem) ? `, ${quem(e.quem)}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
              {r.closure_reason && <p className="mt-3 text-sm text-muted-foreground">Motivo do encerramento: {r.closure_reason}</p>}
              <Link
                href={canReadAuditLog(role) ? `/painel/trilha?registro=${r.id}&periodo=tudo` : `/painel/fornecedores/${r.vendor_id}?aba=historico`}
                className="mt-3 inline-block text-sm font-medium text-primary-text underline underline-offset-2"
              >
                Ver tudo
              </Link>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function Campo({ t, v }: { t: string; v: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{t}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">{v}</dd>
    </div>
  );
}

function Cel({ p, i, marcas }: { p: number; i: number; marcas: string[] }) {
  return (
    <>
      {i === 1 && (
        <span className="flex items-center justify-center text-xs text-muted-foreground" aria-hidden="true">
          {p}
        </span>
      )}
      <span
        aria-hidden="true"
        className={cn(
          "flex h-11 items-center justify-center rounded-md text-center text-xs font-semibold leading-tight",
          CELL_CLASS[riskLevel(p * i)],
          marcas.length > 0 && "border-2 border-foreground",
        )}
      >
        {marcas.join(" · ")}
      </span>
    </>
  );
}
