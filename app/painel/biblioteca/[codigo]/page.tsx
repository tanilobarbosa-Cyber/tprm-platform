import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Card } from "@/components/ui/card";
import { requireStaff } from "@/lib/vendors/session";
import { DEPTH, DOMAIN, ROLE_LABEL, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { EFEITO_SIMPLES, SITUACAO_OBRIGATORIO, normaCurta, ordenarNormas, valePara } from "@/lib/biblioteca/lista";
import { plural } from "@/lib/plural";
import { LogoutButton } from "../../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ficha do controle" };

/** Mesmo formato do código na tabela `controls` (migração 005). */
const CODIGO = /^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2,3}$/;

type Req = { id: string; ref: string; short_title: string; framework_id: string };
type Fw = { id: string; code: string; name: string; version: string | null; licensed: boolean; mapping_verified?: boolean };

/**
 * Ficha do controle (UX-13, item 25: "mostra onde cada controle é usado").
 * O que o fornecedor responde, as normas ligadas e onde o controle aparece hoje:
 * obrigatório da empresa, questionários e achados abertos. As contagens seguem o que a
 * pessoa pode ver (RLS), por isso o texto diz "que você pode ver".
 */
export default async function ControlePage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  if (!CODIGO.test(codigo)) notFound();
  const { supabase, name, role } = await requireStaff();

  const { data: c } = await supabase.from("controls").select("*").eq("code", codigo).maybeSingle();
  if (!c) notFound();

  const [{ data: mp }, { data: fw }, { data: mc }, { data: qi }, { count: achados }] = await Promise.all([
    supabase.from("control_mappings").select("framework_requirements(id, ref, short_title, framework_id)").eq("control_id", c.id),
    supabase.from("frameworks").select("id, code, name, version, licensed, mapping_verified").eq("active", true).order("code"),
    supabase.from("mandatory_controls").select("id, effect, status, solution_types, tiers, personal_data_only, integration_only").eq("control_id", c.id),
    supabase.from("questionnaire_items").select("questionnaire_id").eq("control_id", c.id).limit(1000),
    supabase.from("findings").select("id", { count: "exact", head: true }).eq("control_id", c.id).in("status", ["aberto", "em_tratamento"]),
  ]);

  const reqs = ((mp ?? []) as unknown as { framework_requirements: Req | null }[])
    .map((m) => m.framework_requirements)
    .filter((r): r is Req => !!r);
  const normas = ((fw ?? []) as Fw[])
    .map((f) => ({ ...f, reqs: reqs.filter((r) => r.framework_id === f.id).sort((a, b) => a.ref.localeCompare(b.ref, "pt-BR", { numeric: true })) }))
    .filter((f) => f.reqs.length);
  const ordem = ordenarNormas(normas.map((f) => f.code));
  normas.sort((a, b) => ordem.indexOf(a.code) - ordem.indexOf(b.code));
  const obrigatorios = (mc ?? []) as {
    id: string;
    effect: string;
    status: string;
    solution_types: string[] | null;
    tiers: number[] | null;
    personal_data_only: boolean;
    integration_only: boolean;
  }[];
  const questionarios = new Set(((qi ?? []) as { questionnaire_id: string }[]).map((x) => x.questionnaire_id)).size;

  return (
    <AppShell active="/painel/biblioteca" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <BackLink href="/painel/biblioteca" label="Voltar para a biblioteca" />
          <Breadcrumbs items={[{ label: "Biblioteca de controles", href: "/painel/biblioteca" }, { label: c.code }]} />
          <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="font-mono">{c.code}</span> · {DOMAIN[c.domain] ?? c.domain} · Peso {c.weight} ·{" "}
            {c.origin === "customizado" ? "Controle próprio da empresa" : "Controle da biblioteca"} · {c.active ? "Ativo" : "Inativo"}
          </p>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[1fr_18rem]">
          <div className="space-y-4">
            <Card className="space-y-3 p-5">
              <h2 className="font-semibold">O que o fornecedor responde</h2>
              <p className="text-sm">{c.question}</p>
              {c.evidence_hint && (
                <p className="text-sm">
                  <span className="font-medium">Evidência esperada:</span> {c.evidence_hint}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Entra no questionário: {DEPTH[c.depth] ?? c.depth}
                {c.solution_types?.length
                  ? `, para ${(c.solution_types as string[]).map((s) => SOLUTION_TYPES[s as keyof typeof SOLUTION_TYPES] ?? s).join(", ")}`
                  : ", para todos os tipos de solução"}
                .
              </p>
            </Card>

            <Card className="p-5">
              <h2 className="font-semibold">Normas ligadas</h2>
              {normas.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Nenhuma norma ligada a este controle.</p>
              ) : (
                <ul className="mt-3 space-y-4">
                  {normas.map((f) => (
                    <li key={f.id}>
                      <p className="text-sm font-medium">
                        {f.name}
                        {f.version && <span className="text-muted-foreground"> {f.version}</span>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {f.mapping_verified ? "Números conferidos na fonte oficial" : "Ligação feita pelo autor, a conferir antes de auditoria"}
                        {f.licensed && " · texto protegido: só o número e um título curto nosso"}
                      </p>
                      <ul className="mt-1.5 space-y-1" aria-label={`Requisitos de ${normaCurta(f.code)}`}>
                        {f.reqs.map((r) => (
                          <li key={r.id} className="text-sm">
                            <span className="font-mono text-xs">{r.ref}</span> {r.short_title}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card className="space-y-4 p-5">
            <h2 className="font-semibold">Onde é usado</h2>
            <div>
              <p className="text-sm font-medium">Obrigatório da empresa</p>
              {obrigatorios.length === 0 ? (
                <p className="text-sm text-muted-foreground">Não é obrigatório.</p>
              ) : (
                <ul className="space-y-1">
                  {obrigatorios.map((o) => (
                    <li key={o.id} className="text-sm">
                      <span className="font-medium">{SITUACAO_OBRIGATORIO[o.status] ?? o.status}.</span> Se não cumprir: {EFEITO_SIMPLES[o.effect] ?? o.effect}.
                      Vale para: {valePara(o, SOLUTION_TYPES)}.
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/painel/biblioteca?aba=obrigatorios" className="text-sm font-medium text-primary underline underline-offset-2">
                Ver obrigatórios
              </Link>
            </div>
            <div>
              <p className="text-sm font-medium">Questionários que você pode ver</p>
              <p className="text-sm">{questionarios ? `Em ${plural(questionarios, "questionário", "questionários")}` : "Em nenhum ainda"}</p>
            </div>
            <div>
              <p className="text-sm font-medium">Achados abertos que você pode ver</p>
              <p className="text-sm">{achados ? plural(achados, "achado aberto", "achados abertos") : "Nenhum"}</p>
              {!!achados && (
                <Link href="/painel/achados" className="text-sm font-medium text-primary underline underline-offset-2">
                  Abrir Achados e planos
                </Link>
              )}
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
