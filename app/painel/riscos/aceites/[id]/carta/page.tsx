import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/lib/vendors/session";
import { APPROVAL_LEVEL, LEVEL_LABEL, PARECER_CISO, RISK_CATEGORIES, RISK_SOURCES, ROLE_LABEL, type RiskLevel } from "@/lib/vendors/labels";
import { PrintButton } from "./print-button";
import { dia } from "@/lib/datas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Carta de aceite de risco" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Sig = { level: string; name: string | null; role: string | null; decision: string; note: string | null; signed_at: string; participants?: string | null; minutes_ref?: string | null; condition?: string | null; condition_due?: string | null };
type Snapshot = {
  generated_at: string;
  backfill?: boolean;
  risk: {
    title: string;
    category: string;
    source: string;
    source_ref: string | null;
    vendor: { name: string; is_critical: boolean } | null;
    inherent: { likelihood: number; impact: number; score: number };
    residual: { likelihood: number; impact: number; score: number; level: RiskLevel };
    existing_controls: string | null;
    owner: string | null;
  };
  appetite: { max_residual: number; statement: string } | null;
  acceptance: {
    justification: string;
    compensating_controls: string | null;
    valid_until: string;
    required_levels: string[];
    above_appetite: boolean;
    requested_by: string | null;
    requested_at: string;
  };
  /** Desde a 103 (letter_version 2). */
  ciso_opinion?: { name: string | null; stance: string; opinion: string; at: string; condition: string | null; condition_due: string | null } | null;
  signatures: Sig[];
};

const d = (v: string) => dia(v);
const dt = (v: string) => new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

export default async function CartaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) redirect("/painel/riscos/aceites");
  const { supabase } = await requireStaff();
  const { data } = await supabase.from("risk_acceptance_letters").select("snapshot, sha256, created_at, risk_acceptances(vendor_risks(code))").eq("acceptance_id", id).maybeSingle();
  if (!data) notFound();
  const s = data.snapshot as Snapshot;
  // 111: o número é fixo, então pode vir do registro vivo; o retrato assinado e o SHA-256 não mudam.
  const code = (data.risk_acceptances as unknown as { vendor_risks: { code: string } | null } | null)?.vendor_risks?.code;

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-8 text-sm print:p-0">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/painel/riscos/aceites" className="text-primary hover:underline">← Aceites de risco</Link>
        <PrintButton />
      </div>

      <header className="space-y-1 border-b pb-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Projeto pessoal com dados sintéticos</p>
        <h1 className="text-2xl font-semibold">Carta de aceite de risco</h1>
        <p className="text-muted-foreground">Gerada e congelada em {dt(data.created_at)}, na última assinatura da alçada.</p>
        {s.backfill && (
          <p className="text-xs font-medium text-warning">Carta gerada depois da aprovação: os dados do risco são os do momento da carga.</p>
        )}
      </header>

      <section className="space-y-1">
        <h2 className="font-semibold">Risco</h2>
        <p className="text-base font-medium">{code ? `${code}: ` : ""}{s.risk.title}</p>
        <p>
          {RISK_CATEGORIES[s.risk.category as keyof typeof RISK_CATEGORIES] ?? s.risk.category} · origem{" "}
          {RISK_SOURCES[s.risk.source as keyof typeof RISK_SOURCES] ?? s.risk.source}
          {s.risk.vendor && ` · fornecedor ${s.risk.vendor.name}${s.risk.vendor.is_critical ? " (crítico)" : ""}`}
          {s.risk.source_ref && ` · ${s.risk.source_ref}`}
        </p>
        <p>
          Inerente {s.risk.inherent.score} ({s.risk.inherent.likelihood} × {s.risk.inherent.impact}) · residual{" "}
          <strong>{s.risk.residual.score}</strong> ({s.risk.residual.likelihood} × {s.risk.residual.impact}, {LEVEL_LABEL[s.risk.residual.level]})
        </p>
        <p>Dono do risco: {s.risk.owner ?? "–"}</p>
        {s.risk.existing_controls && <p>Controles existentes: {s.risk.existing_controls}</p>}
      </section>

      <section className="space-y-1">
        <h2 className="font-semibold">Apetite da categoria</h2>
        {s.appetite ? (
          <p>
            Até {s.appetite.max_residual}: {s.appetite.statement}
            {s.acceptance.above_appetite && <strong className="text-destructive"> Este aceite está acima do apetite (exige o comitê).</strong>}
          </p>
        ) : (
          <p>Sem apetite definido no momento do aceite.</p>
        )}
      </section>

      <section className="space-y-1">
        <h2 className="font-semibold">Aceite</h2>
        <p><span className="text-muted-foreground">Justificativa:</span> {s.acceptance.justification}</p>
        <p><span className="text-muted-foreground">Controles compensatórios e condições:</span> {s.acceptance.compensating_controls ?? "–"}</p>
        <p><span className="text-muted-foreground">Válido até:</span> <strong>{d(s.acceptance.valid_until)}</strong>. Depois disso o aceite vence sozinho e o risco volta para revisão.</p>
        <p><span className="text-muted-foreground">Pedido por:</span> {s.acceptance.requested_by ?? "–"} em {dt(s.acceptance.requested_at)}</p>
        <p><span className="text-muted-foreground">Alçada exigida:</span> {s.acceptance.required_levels.map((l) => APPROVAL_LEVEL[l]).join(" + ")}</p>
      </section>

      {s.ciso_opinion && (
        <section className="space-y-1">
          <h2 className="font-semibold">Parecer do CISO</h2>
          <p><strong>{PARECER_CISO[s.ciso_opinion.stance] ?? s.ciso_opinion.stance}.</strong> {s.ciso_opinion.opinion}</p>
          {s.ciso_opinion.condition && <p>Condição: {s.ciso_opinion.condition}, até {d(s.ciso_opinion.condition_due!)}</p>}
          <p className="text-muted-foreground">{s.ciso_opinion.name ?? "CISO"}, em {dt(s.ciso_opinion.at)}. O parecer orienta o comitê e não é veto.</p>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold">Assinaturas</h2>
        <table className="w-full border text-left">
          <thead className="border-b bg-muted/40">
            <tr>
              <th className="p-2 font-medium">Nível</th>
              <th className="p-2 font-medium">Quem</th>
              <th className="p-2 font-medium">Decisão</th>
              <th className="p-2 font-medium">Data</th>
            </tr>
          </thead>
          <tbody>
            {s.signatures.map((g) => (
              <tr key={g.level} className="border-b align-top last:border-0">
                <td className="p-2">{APPROVAL_LEVEL[g.level] ?? g.level}</td>
                <td className="p-2">
                  {g.name ?? "–"}
                  <span className="block text-xs text-muted-foreground">{g.role ? ROLE_LABEL[g.role] ?? g.role : ""}</span>
                  {g.participants && <span className="block text-xs text-muted-foreground">Participaram: {g.participants}</span>}
                  {g.minutes_ref && <span className="block text-xs text-muted-foreground">Referência: {g.minutes_ref}</span>}
                </td>
                <td className="p-2">
                  {g.decision === "aprovado" ? "Aprovado" : "Rejeitado"}
                  {g.note && <span className="block text-xs text-muted-foreground">{g.note}</span>}
                  {g.condition && <span className="block text-xs">Condição: {g.condition}, até {d(g.condition_due!)}</span>}
                </td>
                <td className="p-2 tabular-nums">{dt(g.signed_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className="space-y-1 border-t pt-4 text-xs text-muted-foreground">
        <p>Integridade: SHA-256 do conteúdo congelado</p>
        <p className="break-all font-mono">{data.sha256}</p>
        <p>A carta não pode ser editada nem apagada. Mudanças posteriores no risco não alteram este documento.</p>
      </footer>
    </main>
  );
}
