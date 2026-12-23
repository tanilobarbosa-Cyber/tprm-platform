import { ReadOnlyNotice } from "@/components/app/read-only-notice";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Abas } from "@/components/ui/abas";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { enviosPorModelo, linkAntigoParaMontar, normasDoModelo, textoEnvios } from "@/lib/questionarios/modelos";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";
import { dia } from "@/lib/datas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questionários" };

type Framework = { id: string; code: string; name: string };
type Profile = { id: string; code: string; name: string; description: string | null };
type Saved = {
  id: string;
  name: string;
  tier: number | null;
  solution_type: string | null;
  framework_ids: string[];
  vendor_id: string | null;
  profile_id: string | null;
  created_at: string;
};

/**
 * Questionários (UX-17f, página 18 do desenho): modelos prontos em cartões e, na outra aba,
 * os questionários já criados. Montar fica em /painel/questionarios/montar (página 19).
 */
export default async function QuestionariosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  // Link antigo (ficha do fornecedor, e-mails, favoritos) que montava nesta página: segue para /montar.
  const montar = linkAntigoParaMontar(sp);
  if (montar) redirect(montar);
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) as string | undefined;
  const { supabase, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";

  const [{ data: fw }, { data: pf }, { data: pfw }, { data: vd }, { data: sv }, { data: av }] = await Promise.all([
    supabase.from("frameworks").select("id, code, name").eq("active", true).order("code"),
    supabase.from("question_profiles").select("id, code, name, description").order("name"),
    supabase.from("question_profile_frameworks").select("profile_id, framework_id"),
    supabase.from("vendors").select("id, name").order("name"),
    supabase
      .from("questionnaires")
      .select("id, name, tier, solution_type, framework_ids, vendor_id, profile_id, created_at")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("assessments").select("questionnaire_id").limit(5000),
  ]);
  const frameworks = (fw ?? []) as Framework[];
  const profiles = (pf ?? []) as Profile[];
  const profileFw = (pfw ?? []) as { profile_id: string; framework_id: string }[];
  const vendors = (vd ?? []) as { id: string; name: string }[];
  const saved = (sv ?? []) as Saved[];
  const envios = enviosPorModelo(saved, (av ?? []) as { questionnaire_id: string | null }[]);
  const enviosDoQuestionario = new Map<string, number>();
  for (const a of (av ?? []) as { questionnaire_id: string | null }[])
    if (a.questionnaire_id) enviosDoQuestionario.set(a.questionnaire_id, (enviosDoQuestionario.get(a.questionnaire_id) ?? 0) + 1);

  // Total de perguntas de cada modelo com todos os tiers: o tier do fornecedor só pode diminuir.
  const modelos = await Promise.all(
    profiles.map(async (p) => {
      const ids = profileFw.filter((x) => x.profile_id === p.id).map((x) => x.framework_id);
      const normas = frameworks.filter((f) => ids.includes(f.id));
      const { data } = normas.length
        ? await supabase.rpc("preview_questionnaire", { p_frameworks: normas.map((f) => f.id), p_tier: null, p_solution: null })
        : { data: [] };
      return { ...p, normas, perguntas: ((data ?? []) as unknown[]).length };
    }),
  );

  const paineis = {
    modelos: (
      <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
        {modelos.map((m) => (
          <Card key={m.id} className="flex flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold">{m.name}</h2>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">até {m.perguntas} perguntas</span>
            </div>
            <p className="mt-1 text-sm">{normasDoModelo(m.normas.map((f) => f.name))}</p>
            <p className="mt-3 text-xs text-muted-foreground">Indicado para</p>
            <p className="text-sm font-medium">{m.description ?? "Qualquer fornecedor"}</p>
            <p className="mt-2 text-xs text-muted-foreground">{textoEnvios(envios.get(m.id) ?? 0)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {staff && (
                <Link
                  href={`/painel/questionarios/montar?perfil=${m.code}#fornecedor`}
                  className={buttonVariants({ variant: "outline" })}
                  aria-label={`Enviar ${m.name}`}
                >
                  Enviar
                </Link>
              )}
              <Link
                href={`/painel/questionarios/montar?perfil=${m.code}#previa`}
                className={buttonVariants({ variant: "outline" })}
                aria-label={`Ver perguntas de ${m.name}`}
              >
                Ver perguntas
              </Link>
            </div>
          </Card>
        ))}
        {modelos.length === 0 && <EmptyState title="Nenhum modelo pronto." />}
      </div>
    ),
    criados: (
      <Card className="rola-x relative overflow-x-auto p-5">
        <table className="w-full text-sm">
          <caption className="sr-only">Questionários criados</caption>
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">Nome</th>
              <th scope="col" className="py-2 pr-3 font-medium">Fornecedor</th>
              <th scope="col" className="py-2 pr-3 font-medium">Normas</th>
              <th scope="col" className="py-2 pr-3 font-medium">Tier · tipo</th>
              <th scope="col" className="py-2 pr-3 font-medium">Envios</th>
              <th scope="col" className="py-2 font-medium">Criado em</th>
            </tr>
          </thead>
          <tbody>
            {saved.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="py-2.5 pr-3">
                  <Link href={`/painel/questionarios/${s.id}`} className="font-medium hover:underline">{s.name}</Link>
                </td>
                <td className="py-2.5 pr-3">{s.vendor_id ? vendors.find((v) => v.id === s.vendor_id)?.name ?? "—" : "Sem fornecedor"}</td>
                <td className="py-2.5 pr-3 text-xs">{s.framework_ids.map((id) => frameworks.find((f) => f.id === id)?.code).filter(Boolean).join(" + ")}</td>
                <td className="py-2.5 pr-3 text-xs">
                  {s.tier ? `Tier ${s.tier}` : "Todos"} · {s.solution_type ? SOLUTION_TYPES[s.solution_type as keyof typeof SOLUTION_TYPES] : "qualquer"}
                </td>
                <td className="py-2.5 pr-3 tabular-nums">{enviosDoQuestionario.get(s.id) ?? 0}</td>
                <td className="py-2.5 tabular-nums">{dia(s.created_at)}</td>
              </tr>
            ))}
            {saved.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted-foreground">Nenhum questionário criado.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    ),
  };

  return (
    <AppShell active="/painel/questionarios" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Questionários" }]} />
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Questionários</h1>
            <p className="mt-1 text-sm text-muted-foreground">Escolha um modelo pronto ou monte o seu.</p>
          </div>
          {staff && (
            <Link href="/painel/questionarios/montar" className={cn(buttonVariants(), "mt-6")}>
              Montar questionário
            </Link>
          )}
        </div>

        <ReadOnlyNotice role={role} />
        <FlashMessage ok={one("ok")} />

        <Abas
          label="Questionários"
          inicial={one("aba") ?? "modelos"}
          abas={[
            { id: "modelos", label: "Modelos", count: modelos.length },
            { id: "criados", label: "Criados", count: saved.length },
          ]}
          paineis={paineis}
        />
      </div>
    </AppShell>
  );
}
