import { BackLink } from "@/components/app/back-link";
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
import {
  PASSOS,
  frasesDosExtras,
  gruposDeNormas,
  passoAtual,
  repetidasUnidas,
  tempoResposta,
  totalGravado,
  type Extra,
} from "@/lib/questionarios/montar";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../LogoutButton";
import { createQuestionnaire } from "../actions";
import { ActionForm, BotaoEnviar } from "@/components/ui/action-form";
import { NormasForm } from "@/components/questionarios/normas-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Montar questionário" };

type Framework = { id: string; code: string; name: string; sectors: string[] | null; vendor_flags: string[] | null };
type Profile = { id: string; code: string; name: string; description: string | null };
type Item = { control_id: string; code: string; domain: string; title: string; question: string; weight: number; depth: string; refs: string[] };
type ExtraRow = Extra & { domain: string; question: string; effect: string | null };

/** Quantas normas "Outras normas" mostra antes de "Ver todas" (página 19 do desenho). */
const OUTRAS_VISIVEIS = 8;

/**
 * Montar questionário em 4 etapas (UX-17f2, página 19): Fornecedor, Normas, Perguntas e Enviar.
 * O estado vai no endereço; o banco recalcula tudo ao salvar (create_questionnaire, 054).
 */
export default async function MontarQuestionarioPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) as string | undefined;
  const many = (k: string) => (Array.isArray(sp[k]) ? sp[k] : sp[k] ? [sp[k]] : []) as string[];
  const { supabase, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";

  const [{ data: fw }, { data: pf }, { data: pfw }, { data: vd }, { data: org }] = await Promise.all([
    supabase.from("frameworks").select("id, code, name, sectors, vendor_flags").eq("active", true).order("code"),
    supabase.from("question_profiles").select("id, code, name, description").order("name"),
    supabase.from("question_profile_frameworks").select("profile_id, framework_id"),
    supabase.from("vendors").select("id, name, tier, solution_type, reg_flags").order("name"),
    supabase.from("org_settings").select("sector").maybeSingle(),
  ]);
  const frameworks = (fw ?? []) as Framework[];
  const profiles = (pf ?? []) as Profile[];
  const profileFw = (pfw ?? []) as { profile_id: string; framework_id: string }[];
  const vendors = (vd ?? []) as { id: string; name: string; tier: number | null; solution_type: string | null; reg_flags: string[] | null }[];
  const sector = (org?.sector as string | undefined) ?? "geral";

  const profile = profiles.find((p) => p.code === one("perfil"));
  const vendor = vendors.find((v) => v.id === one("fornecedor"));
  const doPerfil = profile ? frameworks.filter((f) => profileFw.some((x) => x.profile_id === profile.id && x.framework_id === f.id)) : [];
  const suggested = suggestFrameworks(frameworks, sector, vendor?.reg_flags ?? []);
  // Normas marcadas: as que a pessoa marcou; senão as do modelo; senão as sugeridas pela regulação.
  // "m=1": a pessoa já mexeu nas normas (mesmo desmarcando tudo); não volta para as do modelo.
  const escolhidasNaMao = many("fw").length > 0 || one("m") === "1" || one("passo") === "3" || one("passo") === "4";
  let chosen = frameworks.filter((f) => many("fw").includes(f.code));
  if (!escolhidasNaMao && !chosen.length) chosen = doPerfil.length ? doPerfil : suggested.map((x) => x.framework);
  const tierParam = one("tier");
  const tier = tierParam ? (["1", "2", "3"].includes(tierParam) ? Number(tierParam) : null) : (vendor?.tier ?? null);
  const solParam = one("sol");
  // Tipo: vazio = o do fornecedor; "qualquer" = sem filtro (só quando a pessoa escolhe).
  const sol = solParam === "qualquer" ? null : solParam && solParam in SOLUTION_TYPES ? solParam : (vendor?.solution_type ?? null);
  // No endereço só vai o que difere do fornecedor: trocar de fornecedor na etapa 1 não herda o tipo do anterior.
  const solCampo = sol === null ? (vendor?.solution_type ? "qualquer" : "") : sol === vendor?.solution_type ? "" : sol;
  const tierCampo = tier && tier !== vendor?.tier ? String(tier) : "";
  const ids = chosen.map((f) => f.id);
  const passo = passoAtual(one("passo"), ids.length > 0, Boolean(vendor || profile));

  const [{ data: items }, { data: cov }, { data: ex }] = ids.length
    ? await Promise.all([
        supabase.rpc("preview_questionnaire", { p_frameworks: ids, p_tier: tier, p_solution: sol }),
        supabase.rpc("preview_coverage", { p_frameworks: ids, p_tier: tier, p_solution: sol }),
        supabase.rpc("preview_questionnaire_extras", { p_frameworks: ids, p_tier: tier, p_solution: sol, p_vendor: vendor?.id ?? null }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const preview = (items ?? []) as Item[];
  const coverage = (cov ?? []) as Coverage[];
  const extras = (ex ?? []) as ExtraRow[];
  const foraDasNormas = extras.filter((e) => !e.in_frameworks);
  const obrigatoriaNoPreview = new Map(extras.filter((e) => e.in_frameworks).map((e) => [e.control_id, e]));
  const total = totalGravado(preview.length, extras);
  const unidas = repetidasUnidas(preview);

  // Endereço de uma etapa com o estado atual.
  const estado = (extra: Record<string, string> = {}) => {
    const qs = new URLSearchParams();
    if (vendor) qs.set("fornecedor", vendor.id);
    if (tierCampo) qs.set("tier", tierCampo);
    if (solCampo) qs.set("sol", solCampo);
    if (profile) qs.set("perfil", profile.code);
    chosen.forEach((f) => qs.append("fw", f.code));
    for (const [k, v] of Object.entries(extra)) qs.set(k, v);
    return `/painel/questionarios/montar?${qs.toString()}`;
  };
  const back = estado({ passo: "4" });
  const ocultos = (sem: string[]) => (
    <>
      {!sem.includes("fornecedor") && vendor && <input type="hidden" name="fornecedor" value={vendor.id} />}
      {!sem.includes("tier") && <input type="hidden" name="tier" value={tierCampo} />}
      {!sem.includes("sol") && <input type="hidden" name="sol" value={solCampo} />}
      {profile && <input type="hidden" name="perfil" value={profile.code} />}
      {!sem.includes("fw") && chosen.map((f) => <input key={f.id} type="hidden" name="fw" value={f.code} />)}
    </>
  );
  const subtitulo = vendor
    ? `Para ${vendor.name}${tier ? `, Tier ${tier}` : ""}${sol ? `, ${SOLUTION_TYPES[sol as keyof typeof SOLUTION_TYPES]}` : ""}.`
    : `Sem fornecedor${tier ? `, Tier ${tier}` : ""}${sol ? `, ${SOLUTION_TYPES[sol as keyof typeof SOLUTION_TYPES]}` : ""}${profile ? `. Modelo: ${profile.name}` : ""}.`;
  // Em cima: as sugeridas pela regulação (setor e marcas do fornecedor) e as do modelo escolhido.
  const grupos = gruposDeNormas(frameworks, [...suggested.map((x) => x.framework.id), ...doPerfil.map((f) => f.id)]);
  const tituloSugeridas = vendor ? "Sugeridas para este fornecedor" : profile ? `Do modelo ${profile.name}` : "Sugeridas pela regulação";
  const motivo = new Map<string, string>([
    ...doPerfil.map((f) => [f.id, `modelo ${profile?.name}`] as [string, string]),
    ...suggested.map((x) => [x.framework.id, x.reason] as [string, string]),
  ]);
  const caixa = (f: Framework) => (
    <label key={f.id} className="flex min-w-0 items-center gap-2 py-1.5 text-sm">
      <input type="checkbox" name="fw" value={f.code} defaultChecked={chosen.some((c) => c.id === f.id)} className="size-4 shrink-0 accent-[var(--primary)]" />
      <span className="min-w-0">
        {f.name}
        {motivo.get(f.id) && <span className="block text-xs text-muted-foreground">por {motivo.get(f.id)}</span>}
      </span>
    </label>
  );
  const formId = `passo-${passo}`;

  return (
    <AppShell active="/painel/questionarios" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href="/painel/questionarios" label="Voltar para questionários" />
          <Breadcrumbs items={[{ label: "Questionários", href: "/painel/questionarios" }, { label: "Montar questionário" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Montar questionário</h1>
          <p className="mt-1 text-sm text-muted-foreground">{subtitulo}</p>
        </div>

        <ReadOnlyNotice role={role} />
        <FlashMessage ok={one("ok")} />

        <nav aria-label="Etapas">
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {PASSOS.map((p) => {
              const feito = p.n < passo;
              const alcancavel = p.n <= 2 || ids.length > 0;
              const conteudo = (
                <>
                  <span className={cn("block h-1 rounded-full", p.n <= passo ? "bg-primary" : "bg-muted")} aria-hidden="true" />
                  <span className={cn("mt-2 block text-sm", p.n === passo ? "font-semibold" : "text-muted-foreground")}>
                    {p.n}. {p.label}
                    {feito && <span className="sr-only"> (feita)</span>}
                  </span>
                </>
              );
              return (
                <li key={p.n} aria-current={p.n === passo ? "step" : undefined}>
                  {p.n !== passo && alcancavel ? (
                    <Link href={estado({ passo: String(p.n) })} className="block rounded hover:underline">
                      {conteudo}
                    </Link>
                  ) : (
                    conteudo
                  )}
                </li>
              );
            })}
          </ol>
        </nav>

        <div className={cn("grid gap-4 [&>*]:min-w-0", passo > 1 && "lg:grid-cols-[1fr_22rem]")}>
          <Card className="p-5">
            {passo === 1 && (
              <form id={formId} className="space-y-4">
                <h2 className="text-lg font-semibold">Fornecedor</h2>
                <p className="text-sm text-muted-foreground">O fornecedor preenche o tier e o tipo de solução, e as normas sugeridas pela regulação.</p>
                <input type="hidden" name="passo" value="2" />
                {ocultos(["fornecedor", "tier", "sol", "fw"])}
                <div className="grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
                  <div id="fornecedor-campo" className="space-y-1.5">
                    <Label htmlFor="fornecedor">Fornecedor</Label>
                    <Select id="fornecedor" name="fornecedor" defaultValue={vendor?.id ?? ""}>
                      <option value="">Nenhum (questionário modelo)</option>
                      {vendors.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="tier">Tier</Label>
                    <Select id="tier" name="tier" defaultValue={tierCampo}>
                      <option value="">{vendor?.tier ? `O do fornecedor (Tier ${vendor.tier})` : "Todos os controles"}</option>
                      <option value="1">Tier 1 · alto (tudo)</option>
                      <option value="2">Tier 2 · moderado</option>
                      <option value="3">Tier 3 · baixo (essencial)</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sol">Tipo de solução</Label>
                    <Select id="sol" name="sol" defaultValue={solCampo}>
                      <option value="">{vendor?.solution_type ? `O do fornecedor (${SOLUTION_TYPES[vendor.solution_type as keyof typeof SOLUTION_TYPES]})` : "Qualquer"}</option>
                      {vendor?.solution_type && <option value="qualquer">Qualquer</option>}
                      {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
                        <option key={k} value={k}>{l}</option>
                      ))}
                    </Select>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Setor da empresa: {SECTORS[sector as keyof typeof SECTORS] ?? sector}. Fornecedor de Tier mais alto não aceita questionário de tier mais baixo.
                </p>
                <Button type="submit">Continuar</Button>
              </form>
            )}

            {passo === 2 && (
              <NormasForm id={formId} atual="2" proximo="3">
                <input type="hidden" name="m" value="1" />
                {ocultos(["fw"])}
                <fieldset className="min-w-0">
                  <legend className="text-lg font-semibold">Normas</legend>
                  {grupos.sugeridas.length > 0 && (
                    <>
                      <h3 className="mt-3 text-sm font-semibold">{tituloSugeridas}</h3>
                      <div className="mt-1 grid gap-x-6 sm:grid-cols-2 [&>*]:min-w-0">{grupos.sugeridas.map(caixa)}</div>
                      <hr className="my-4" />
                    </>
                  )}
                  <h3 className="text-sm font-semibold">{grupos.sugeridas.length ? "Outras normas" : "Escolha as normas"}</h3>
                  <div className="mt-1 grid gap-x-6 sm:grid-cols-2 [&>*]:min-w-0">{grupos.outras.slice(0, OUTRAS_VISIVEIS).map(caixa)}</div>
                  {grupos.outras.length > OUTRAS_VISIVEIS && (
                    <details className="mt-1" open={grupos.outras.slice(OUTRAS_VISIVEIS).some((f) => chosen.some((c) => c.id === f.id))}>
                      <summary className="cursor-pointer text-sm font-medium text-primary underline">Ver todas as {frameworks.length}</summary>
                      <div className="mt-1 grid gap-x-6 sm:grid-cols-2 [&>*]:min-w-0">{grupos.outras.slice(OUTRAS_VISIVEIS).map(caixa)}</div>
                    </details>
                  )}
                </fieldset>
                <div className="mt-4">
                  <p className="text-xs text-muted-foreground">
                    Modelos prontos:{" "}
                    {profiles.map((p, i) => (
                      <span key={p.id}>
                        {i > 0 && " · "}
                        <Link href={`/painel/questionarios/montar?${new URLSearchParams({ ...(vendor ? { fornecedor: vendor.id } : {}), perfil: p.code, passo: "2" })}`} className="text-primary hover:underline">
                          {p.name}
                        </Link>
                      </span>
                    ))}
                  </p>
                </div>
              </NormasForm>
            )}

            {passo === 3 && (
              <div id="previa">
                <h2 className="text-lg font-semibold">Perguntas</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  As perguntas vêm da biblioteca de controles. Obrigatórias da empresa e bloqueios do tier entram sempre, e o banco confere tudo de novo ao salvar.
                </p>
                <form id={formId}>
                  <input type="hidden" name="passo" value="4" />
                  {ocultos([])}
                </form>
                <ol className="mt-4 space-y-3">
                  {preview.map((i, n) => {
                    const obr = obrigatoriaNoPreview.get(i.control_id);
                    return (
                      <li key={i.control_id} className="border-b pb-3 last:border-0">
                        <p className="text-xs text-muted-foreground">
                          {n + 1}. {DOMAIN[i.domain]} · <span className="font-mono">{i.code}</span>
                          {obr && <span className="ml-1 font-semibold text-foreground">· Obrigatória</span>}
                        </p>
                        <p className="mt-0.5 text-sm">{i.question}</p>
                        <p className="mt-1 flex flex-wrap gap-1">
                          {i.refs.map((r) => (
                            <span key={r} className="rounded border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">{r}</span>
                          ))}
                        </p>
                      </li>
                    );
                  })}
                  {foraDasNormas.map((e, n) => (
                    <li key={e.control_id} className="border-b pb-3 last:border-0">
                      <p className="text-xs text-muted-foreground">
                        {preview.length + n + 1}. {DOMAIN[e.domain]} · <span className="font-mono">{e.code}</span>
                        <span className="ml-1 font-semibold text-foreground">· {e.kind === "obrigatoria" ? "Obrigatória da empresa" : "Bloqueio do tier"}</span>
                      </p>
                      <p className="mt-0.5 text-sm">{e.question}</p>
                    </li>
                  ))}
                  {total === 0 && <li className="py-6 text-center text-sm text-muted-foreground">Nenhum controle para essa combinação.</li>}
                </ol>
              </div>
            )}

            {passo === 4 && (
              <div>
                <h2 className="text-lg font-semibold">Enviar</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Salve o questionário e, na tela seguinte, escolha o contato e o prazo. As perguntas ficam congeladas: mudanças na biblioteca valem só para os próximos.
                </p>
                {staff ? (
                  <ActionForm id={formId} action={createQuestionnaire} className="mt-4 max-w-md space-y-2">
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
                      data-aviso="Dê um nome ao questionário, com no mínimo 3 caracteres."
                      defaultValue={vendor ? `${profile?.name ?? "Due diligence"} · ${vendor.name}` : profile?.name ?? chosen.map((c) => c.code).join(" + ")}
                    />
                    <BotaoEnviar enviando="Salvando...">Salvar e ir para o envio</BotaoEnviar>
                  </ActionForm>
                ) : (
                  <p className="mt-4 text-sm">Só analista e administrador salvam questionários.</p>
                )}
              </div>
            )}
          </Card>

          {passo > 1 && (
            <Card className="h-fit p-5">
              <p className="text-xs text-muted-foreground">Resultado</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">{total} perguntas</p>
              <p className="mt-2 text-sm">
                {unidas > 0 && `${unidas} ${unidas === 1 ? "repetida foi unida" : "repetidas foram unidas"}. `}
                {total > 0 && `Leva ${tempoResposta(total)} para responder.`}
                {!ids.length && "Marque pelo menos uma norma."}
              </p>
              {coverage.length > 0 && (
                <div className="mt-4">
                  <CoverageBars rows={coverage} />
                </div>
              )}
              {frasesDosExtras(extras).length > 0 && (
                <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">{frasesDosExtras(extras).join(" ")}</p>
              )}
              {passo < 4 && (
                <Button type="submit" form={formId} className="mt-4 w-full" disabled={passo === 3 && total === 0}>
                  Continuar
                </Button>
              )}
            </Card>
          )}
        </div>
      </div>
    </AppShell>
  );
}
