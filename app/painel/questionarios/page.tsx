import { ReadOnlyNotice } from "@/components/app/read-only-notice";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { CoverageBars, type Coverage } from "@/components/library/coverage";
import { requireStaff } from "@/lib/vendors/session";
import { DOMAIN, ROLE_LABEL, SECTORS, SOLUTION_TYPES, suggestFrameworks } from "@/lib/vendors/labels";
import { LogoutButton } from "../LogoutButton";
import { createQuestionnaire } from "./actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questionários" };

type Framework = { id: string; code: string; name: string; sectors: string[] | null; vendor_flags: string[] | null };
type Profile = { id: string; code: string; name: string; description: string | null };
type Item = { control_id: string; code: string; domain: string; title: string; question: string; weight: number; depth: string; refs: string[] };
type Saved = { id: string; name: string; tier: number | null; solution_type: string | null; framework_ids: string[]; vendor_id: string | null; created_at: string };

export default async function QuestionariosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) as string | undefined;
  const many = (k: string) => (Array.isArray(sp[k]) ? sp[k] : sp[k] ? [sp[k]] : []) as string[];
  const { supabase, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";

  const [{ data: fw }, { data: pf }, { data: pfw }, { data: vd }, { data: sv }, { data: org }] = await Promise.all([
    supabase.from("frameworks").select("id, code, name, sectors, vendor_flags").eq("active", true).order("code"),
    supabase.from("question_profiles").select("id, code, name, description").order("name"),
    supabase.from("question_profile_frameworks").select("profile_id, framework_id"),
    supabase.from("vendors").select("id, name, tier, solution_type, reg_flags").order("name"),
    supabase.from("questionnaires").select("id, name, tier, solution_type, framework_ids, vendor_id, created_at").order("created_at", { ascending: false }).limit(20),
    supabase.from("org_settings").select("sector").maybeSingle(),
  ]);
  const frameworks = (fw ?? []) as Framework[];
  const profiles = (pf ?? []) as Profile[];
  const profileFw = (pfw ?? []) as { profile_id: string; framework_id: string }[];
  const vendors = (vd ?? []) as { id: string; name: string; tier: number | null; solution_type: string | null; reg_flags: string[] | null }[];
  const sector = (org?.sector as string | undefined) ?? "geral";
  const saved = (sv ?? []) as Saved[];

  const profile = profiles.find((p) => p.code === one("perfil"));
  const vendor = vendors.find((v) => v.id === one("fornecedor"));
  let chosen = frameworks.filter((f) => many("fw").includes(f.code));
  if (!chosen.length && profile) chosen = frameworks.filter((f) => profileFw.some((x) => x.profile_id === profile.id && x.framework_id === f.id));
  // Sector pack + vendor marks. Pre-checked only when nothing was chosen by hand or by profile.
  const suggested = suggestFrameworks(frameworks, sector, vendor?.reg_flags ?? []);
  const usedSuggestion = !chosen.length && suggested.length > 0;
  if (usedSuggestion) chosen = suggested.map((x) => x.framework);
  const tierParam = one("tier");
  const tier = tierParam ? (["1", "2", "3"].includes(tierParam) ? Number(tierParam) : null) : (vendor?.tier ?? null);
  const solParam = one("sol");
  const sol = solParam !== undefined ? (solParam in SOLUTION_TYPES ? solParam : null) : (vendor?.solution_type ?? null);
  const ids = chosen.map((f) => f.id);

  const [{ data: items }, { data: cov }] = ids.length
    ? await Promise.all([
        supabase.rpc("preview_questionnaire", { p_frameworks: ids, p_tier: tier, p_solution: sol }),
        supabase.rpc("preview_coverage", { p_frameworks: ids, p_tier: tier, p_solution: sol }),
      ])
    : [{ data: [] }, { data: [] }];
  const preview = (items ?? []) as Item[];
  const coverage = (cov ?? []) as Coverage[];
  const totalRefs = preview.reduce((n, i) => n + i.refs.length, 0);
  const qs = new URLSearchParams();
  chosen.forEach((f) => qs.append("fw", f.code));
  if (tier) qs.set("tier", String(tier));
  if (sol) qs.set("sol", sol);
  if (vendor) qs.set("fornecedor", vendor.id);
  const back = `/painel/questionarios?${qs.toString()}`;

  return (
    <AppShell active="/painel/questionarios" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Questionários" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Questionários</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            Escolha os frameworks (ou um perfil pronto), o tier e o tipo de solução. O sistema junta os controles mapeados sem
            repetir pergunta e mostra quanto de cada framework fica coberto.
          </p>
        </div>

        <ReadOnlyNotice role={role} />
        <FlashMessage ok={one("ok")} />

        <Card className="p-5">
          <form className="grid gap-5 lg:grid-cols-[1fr_16rem]">
            <fieldset>
              <legend className="text-sm font-medium">Frameworks</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {frameworks.map((f) => (
                  <label key={f.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input type="checkbox" name="fw" value={f.code} defaultChecked={chosen.some((c) => c.id === f.id)} className="size-4" />
                    {f.name}
                  </label>
                ))}
              </div>
              {suggested.length > 0 && (
                <div className="mt-3 rounded-md border border-primary/40 bg-primary/5 p-3 text-xs">
                  <p className="font-medium">
                    Sugeridas pela regulação{usedSuggestion ? " (já marcadas)" : ""}:
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {suggested.map((x) => (
                      <li key={x.framework.id}>
                        {x.framework.name} <span className="text-muted-foreground">· por {x.reason}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-muted-foreground">
                    Setor da empresa: {SECTORS[sector as keyof typeof SECTORS] ?? sector}.{" "}
                    <Link href="/painel/biblioteca?aba=setor#setor" className="text-primary hover:underline">Ver setor</Link>
                  </p>
                </div>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                Perfis prontos:{" "}
                {profiles.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && " · "}
                    <Link href={`/painel/questionarios?perfil=${p.code}`} className="text-primary hover:underline" title={p.description ?? undefined}>
                      {p.name}
                    </Link>
                  </span>
                ))}
              </p>
            </fieldset>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="fornecedor">Fornecedor (preenche tier e tipo)</Label>
                <Select id="fornecedor" name="fornecedor" defaultValue={vendor?.id ?? ""}>
                  <option value="">Nenhum</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tier">Tier</Label>
                <Select id="tier" name="tier" defaultValue={tier ? String(tier) : ""}>
                  <option value="">Todos os controles</option>
                  <option value="1">Tier 1 · alto (tudo)</option>
                  <option value="2">Tier 2 · moderado</option>
                  <option value="3">Tier 3 · baixo (essencial)</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sol">Tipo de solução</Label>
                <Select id="sol" name="sol" defaultValue={sol ?? ""}>
                  <option value="">Qualquer</option>
                  {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </Select>
              </div>
              <Button type="submit" variant="outline" className="w-full">Ver prévia</Button>
            </div>
          </form>
        </Card>

        {ids.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
            <div className="space-y-4">
              <Card className="p-5">
                <h2 className="font-semibold">Cobertura por framework</h2>
                <p className="mt-1 text-xs text-muted-foreground">Requisitos da biblioteca que este questionário cobre.</p>
                <div className="mt-4">
                  <CoverageBars rows={coverage} />
                </div>
              </Card>
              <Card className="p-5">
                <p className="text-3xl font-semibold tabular-nums">{preview.length}</p>
                <p className="text-sm text-muted-foreground">
                  perguntas, cobrindo {totalRefs} referências. Sem a biblioteca unificada seriam até {totalRefs} perguntas.
                </p>
                {staff && preview.length > 0 && (
                  <ActionForm action={createQuestionnaire} className="mt-4 space-y-2 border-t pt-4">
                    {ids.map((id) => (
                      <input key={id} type="hidden" name="framework_id" value={id} />
                    ))}
                    <input type="hidden" name="tier" value={tier ?? ""} />
                    <input type="hidden" name="solution_type" value={sol ?? ""} />
                    <input type="hidden" name="vendor_id" value={vendor?.id ?? ""} />
                    <input type="hidden" name="profile_id" value={profile?.id ?? ""} />
                    <input type="hidden" name="back" value={back} />
                    <Label htmlFor="qname">Nome do questionário</Label>
                    <Input
                      id="qname"
                      name="name"
                      required
                      minLength={3}
                      maxLength={150}
                      defaultValue={vendor ? `Due diligence ${vendor.name}` : chosen.map((c) => c.code).join(" + ")}
                    />
                    <Button type="submit" className="w-full">Salvar questionário</Button>
                  </ActionForm>
                )}
              </Card>
            </div>

            <Card className="p-5">
              <h2 className="font-semibold">Prévia das perguntas</h2>
              <ol className="mt-3 space-y-3">
                {preview.map((i, n) => (
                  <li key={i.control_id} className="border-b pb-3 last:border-0">
                    <p className="text-xs text-muted-foreground">
                      {n + 1}. {DOMAIN[i.domain]} · <span className="font-mono">{i.code}</span> · peso {i.weight}
                    </p>
                    <p className="mt-0.5 text-sm">{i.question}</p>
                    <p className="mt-1 flex flex-wrap gap-1">
                      {i.refs.map((r) => (
                        <span key={r} className="rounded border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{r}</span>
                      ))}
                    </p>
                  </li>
                ))}
                {preview.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nenhum controle para essa combinação.</li>}
              </ol>
            </Card>
          </div>
        )}

        <Card className="rola-x relative overflow-x-auto p-5">
          <h2 className="mb-3 font-semibold">Questionários salvos</h2>
          <table className="w-full text-sm">
            <caption className="sr-only">Questionários salvos</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Nome</th>
                <th scope="col" className="py-2 pr-3 font-medium">Frameworks</th>
                <th scope="col" className="py-2 pr-3 font-medium">Tier · tipo</th>
                <th scope="col" className="py-2 font-medium">Criado em</th>
              </tr>
            </thead>
            <tbody>
              {saved.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="py-2.5 pr-3">
                    <Link href={`/painel/questionarios/${s.id}`} className="font-medium hover:underline">{s.name}</Link>
                    {s.vendor_id && <span className="block text-xs text-muted-foreground">{vendors.find((v) => v.id === s.vendor_id)?.name}</span>}
                  </td>
                  <td className="py-2.5 pr-3 text-xs">{s.framework_ids.map((id) => frameworks.find((f) => f.id === id)?.code).filter(Boolean).join(" + ")}</td>
                  <td className="py-2.5 pr-3 text-xs">
                    {s.tier ? `Tier ${s.tier}` : "todos"} · {s.solution_type ? SOLUTION_TYPES[s.solution_type as keyof typeof SOLUTION_TYPES] : "qualquer"}
                  </td>
                  <td className="py-2.5 tabular-nums">{dia(s.created_at)}</td>
                </tr>
              ))}
              {saved.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted-foreground">Nenhum questionário salvo.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </AppShell>
  );
}
