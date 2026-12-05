import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { FlashMessage } from "@/components/vendors/flash";
import { CoverageBars, type Coverage } from "@/components/library/coverage";
import { requireStaff } from "@/lib/vendors/session";
import { DOMAIN, ROLE_LABEL, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questionário" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Item = { position: number; code: string; domain: string; title: string; question: string; evidence_hint: string | null; weight: number; refs: string[] };

export default async function QuestionarioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();

  const { data: q } = await supabase.from("questionnaires").select("*").eq("id", id).maybeSingle();
  if (!q) notFound();
  const [{ data: it }, { data: cov }, { data: v }] = await Promise.all([
    supabase.from("questionnaire_items").select("*").eq("questionnaire_id", id).order("position"),
    supabase.rpc("questionnaire_coverage", { p_questionnaire: id }),
    q.vendor_id ? supabase.from("vendors").select("id, name").eq("id", q.vendor_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const items = (it ?? []) as Item[];
  const domains = Object.keys(DOMAIN).filter((d) => items.some((i) => i.domain === d));

  return (
    <AppShell active="/painel/questionarios" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <p className="text-sm text-muted-foreground">
            <Link href="/painel/questionarios" className="hover:underline">Questionários</Link> › {q.name}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{q.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              v && `Fornecedor: ${v.name}`,
              q.tier ? `Tier ${q.tier}` : "Todos os tiers",
              q.solution_type ? SOLUTION_TYPES[q.solution_type as keyof typeof SOLUTION_TYPES] : null,
              `${items.length} perguntas`,
              `criado em ${new Date(q.created_at).toLocaleDateString("pt-BR")}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        <FlashMessage erro={sp.erro} ok={sp.ok} />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
          <Card className="h-fit p-5">
            <h2 className="font-semibold">Cobertura por framework</h2>
            <div className="mt-4">
              <CoverageBars rows={(cov ?? []) as Coverage[]} />
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              As perguntas ficam congeladas neste questionário. Mudanças na biblioteca valem só para os próximos. O envio ao
              fornecedor chega no próximo incremento.
            </p>
          </Card>
          <Card className="p-5">
            {domains.map((d) => (
              <section key={d} className="mb-5 last:mb-0">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{DOMAIN[d]}</h2>
                <ol className="mt-2 space-y-3">
                  {items
                    .filter((i) => i.domain === d)
                    .map((i) => (
                      <li key={i.position} className="border-b pb-3 last:border-0">
                        <p className="text-sm">
                          <span className="mr-1 tabular-nums text-muted-foreground">{i.position}.</span>
                          {i.question}
                        </p>
                        {i.evidence_hint && <p className="mt-1 text-xs text-muted-foreground">Evidência esperada: {i.evidence_hint}</p>}
                        <p className="mt-1 flex flex-wrap gap-1">
                          {i.refs.map((r) => (
                            <span key={r} className="rounded border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{r}</span>
                          ))}
                        </p>
                      </li>
                    ))}
                </ol>
              </section>
            ))}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
