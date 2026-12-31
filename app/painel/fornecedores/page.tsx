import { canReadVendorContacts } from "@/lib/rbac";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { Building2, CircleCheck, Download, Plus, Star, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { IntoView } from "@/components/ui/into-view";
import { EmptyState } from "@/components/ui/empty-state";
import { AppShell } from "@/components/app/app-shell";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/field";
import { AvisoSoEquipe, FlashMessage } from "@/components/vendors/flash";
import { LogoutButton } from "../LogoutButton";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LEVEL_CLASS, LEVEL_LABEL, riskLevel, STATUS, TIER_CLASS } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { purgeDemo } from "./actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { hojeISO } from "@/lib/datas";
import { passoCurto, type EntradaFicha } from "@/lib/vendors/etapas";
import { FiltrosAuto } from "@/components/vendors/filtros-auto";
import { BarraDoLote, LOTE_FORM, MarcarTodos } from "@/components/vendors/lote";
import { filtrosCanonicos, visaoAtiva, VISOES_PRONTAS, type Visao } from "@/lib/vendors/visoes";
import { aplicarFiltros, VENDOR_SELECT } from "@/lib/vendors/lista";
import { apagarVisao, salvarVisao } from "./lote-actions";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const metadata: Metadata = { title: "Fornecedores" };

type Row = {
  id: string;
  name: string;
  service_category: string;
  tier: number | null;
  status: keyof typeof STATUS;
  is_critical: boolean;
  critical_suggested: boolean;
  next_review_at: string | null;
  is_demo: boolean;
  business_owner_id: string | null;
  owner_transferred_at: string | null;
  area_id: string | null;
  business_areas: { name: string } | null;
  vendor_risks: { residual_score: number; status: string }[];
  vendor_contacts: { email: string; active: boolean }[];
};

export default async function FornecedoresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  // Contatos do portal (038): só analista, admin e Encarregado leem; para os demais o embed vem vazio.
  const showContacts = canReadVendorContacts(role);

  const hoje = hojeISO();
  const statusKeys = Object.keys(STATUS);
  const query = aplicarFiltros(supabase.from("vendors").select(VENDOR_SELECT), sp, statusKeys, hoje)
    .order("tier", { ascending: true, nullsFirst: false })
    .order("name");
  const q = (sp.q ?? "").trim().slice(0, 100);
  // Filtros em forma canônica: marcam a aba certa e são o que "Salvar esta visão" grava.
  const filtros = filtrosCanonicos(sp, statusKeys);
  const podeAgir = role === "admin" || role === "analyst";
  const podeSalvar = role !== "visitante" && role !== "auditor";

  const [{ data, error }, { data: areaData }, { data: viewData }, { data: qData }] = await Promise.all([
    query,
    supabase.from("business_areas").select("id, name").order("name"),
    supabase.from("saved_views").select("id, name, query").eq("page", "fornecedores").order("created_at"),
    podeAgir
      ? supabase.from("questionnaires").select("id, name").is("vendor_id", null).order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] }),
  ]);
  const salvas: Visao[] = ((viewData ?? []) as { id: string; name: string; query: string }[]).map((v) => ({ id: v.id, nome: v.name, query: v.query, salva: true }));
  const visoes = [...VISOES_PRONTAS, ...salvas];
  const ativa = visaoAtiva(filtros, visoes);
  const questionarios = ((qData ?? []) as { id: string; name: string }[]).map((x) => ({ id: x.id, nome: x.name }));
  const prazoMinimo = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const rows = (data ?? []) as unknown as Row[];
  // UX-17a (página 13): decisão e próximo passo de cada linha, com a mesma regra da ficha (lib/vendors/etapas.ts).
  const vids = rows.map((r) => r.id);
  const [{ data: decData }, { data: avData }, { data: achData }] = vids.length
    ? await Promise.all([
        supabase.from("vendor_decisions").select("vendor_id, assessment_id, status, verdict, valid_until, decided_at").in("vendor_id", vids).in("status", ["pendente", "vigente"]).order("decided_at", { ascending: false }),
        supabase.from("assessments").select("vendor_id, id, status, due_date, submitted_at, created_at").in("vendor_id", vids).neq("status", "cancelado").order("created_at", { ascending: false }),
        supabase.from("findings").select("vendor_id").in("vendor_id", vids).neq("status", "encerrado"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  type Dec = { vendor_id: string; assessment_id: string | null; status: string; verdict: string; valid_until: string | null };
  type Av = { vendor_id: string; id: string; status: string; due_date: string; submitted_at: string | null };
  const decs = (decData ?? []) as Dec[];
  const avs = (avData ?? []) as Av[];
  const achados = new Map<string, number>();
  for (const f of (achData ?? []) as { vendor_id: string }[]) achados.set(f.vendor_id, (achados.get(f.vendor_id) ?? 0) + 1);
  const areas = (areaData ?? []) as { id: string; name: string }[];
  if (error) console.error("[vendors] list", error.message);
  const { data: memberData } = await supabase.rpc("list_members");
  const members = (memberData ?? []) as { user_id: string; display_name: string; role: string; is_active: boolean }[];
  // Dono de negócio é sempre um dono de risco ativo (mesma lista da ficha do fornecedor).
  const donos = members.filter((m) => m.role === "risk_owner" && m.is_active).map((m) => ({ id: m.user_id, nome: m.display_name }));
  const ownerName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name;

  const total = rows.length;
  const encerrados = rows.filter((r) => r.status === "encerrado").length;
  const critical = rows.filter((r) => r.is_critical).length;
  const suggestedOnly = rows.filter((r) => r.critical_suggested && !r.is_critical).length;
  const today = hoje;
  const entradaDe = (r: Row): EntradaFicha => {
    const meus = avs.filter((a) => a.vendor_id === r.id);
    const concluida = meus.find((a) => a.status === "concluido") ?? null;
    const ciclo = decs.filter((d) => d.vendor_id === r.id);
    const vigente = ciclo.find((d) => d.status === "vigente") ?? null;
    return {
      vendorId: r.id,
      ultima: meus[0] ?? null,
      decididaUltima: !!concluida && ciclo.some((d) => d.assessment_id === concluida.id),
      vigente: vigente ? { verdict: vigente.verdict, valid_until: vigente.valid_until } : null,
      excecaoPendente: ciclo.some((d) => d.status === "pendente"),
      semTier: r.tier == null,
      achadosAbertos: achados.get(r.id) ?? 0,
      proximaReavaliacao: r.next_review_at,
      hoje,
      staff: podeAgir,
      decide: role === "analyst",
    };
  };
  const overdue = rows.filter((r) => r.next_review_at && r.next_review_at < today).length;
  const ownerPending = rows.filter((r) => !r.business_owner_id || r.owner_transferred_at).length;

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Fornecedores" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Fornecedores</h1>
            <p role="status" className="mt-1 text-sm text-muted-foreground">
              {total} {total === 1 ? "fornecedor" : "fornecedores"}, {critical} {critical === 1 ? "crítico" : "críticos"}
              {encerrados > 0 && `, ${encerrados} ${encerrados === 1 ? "encerrado" : "encerrados"}`}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/painel/fornecedores/csv${filtros ? `?${filtros}` : ""}`} className={buttonVariants({ variant: "outline" })} download>
              <Download aria-hidden="true" /> Exportar CSV
            </a>
            {podeAgir && (
              <Link href="/painel/fornecedores/novo" className={buttonVariants()}>
                <Plus aria-hidden="true" /> Novo fornecedor
              </Link>
            )}
          </div>
        </div>

        <FlashMessage ok={sp.ok} />
        <LoteMensagem sp={sp} />
        <AvisoSoEquipe aviso={sp.aviso} />

        {(suggestedOnly > 0 || overdue > 0 || ownerPending > 0) && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {suggestedOnly > 0 && <li className="font-medium text-warning-text">{suggestedOnly === 1 ? "1 sugerido como crítico, sem confirmação" : `${suggestedOnly} sugeridos como críticos, sem confirmação`}</li>}
            {overdue > 0 && (
              <li>
                <Link href="/painel/fornecedores?reavaliar=60" className="font-medium text-destructive hover:underline">{overdue} com reavaliação vencida</Link>
              </li>
            )}
            {ownerPending > 0 && (
              <li>
                <Link href="/painel/fornecedores?dono=pendente" className="font-medium text-warning-text hover:underline">{ownerPending} sem dono ou com dono transferido</Link>
              </li>
            )}
          </ul>
        )}

        <nav aria-label="Visões da lista" className="flex flex-wrap items-center gap-x-1 border-b">
          {visoes.map((v) => {
            const atual = ativa?.id === v.id;
            return (
              <Link
                key={v.id}
                href={v.query ? `/painel/fornecedores?${v.query}` : "/painel/fornecedores"}
                aria-current={atual ? "page" : undefined}
                className={cn(
                  "-mb-px border-b-2 px-3 py-2 text-sm font-medium",
                  atual ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {v.nome}
              </Link>
            );
          })}
          {podeSalvar && !ativa && (
            <details className="relative">
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-primary">Salvar esta visão</summary>
              <ActionForm action={salvarVisao} className="absolute z-10 mt-1 flex w-72 flex-col gap-2 rounded-lg border bg-card p-3 shadow-md">
                <input type="hidden" name="filtros" value={filtros} />
                <label htmlFor="visao-nome" className="text-sm font-medium">Nome da visão</label>
                <Input id="visao-nome" name="nome" required maxLength={40} placeholder="Ex.: Tier 1 de TI" />
                <p className="text-xs text-muted-foreground">Guarda só os filtros de agora. Só você vê esta visão.</p>
                <Button type="submit" size="sm">Salvar visão</Button>
              </ActionForm>
            </details>
          )}
          {ativa?.salva && podeSalvar && (
            <ActionForm action={apagarVisao.bind(null, ativa.id)} className="ml-auto">
              <Button type="submit" variant="ghost" size="sm">
                <X aria-hidden="true" /> Apagar a visão “{ativa.nome}”
              </Button>
            </ActionForm>
          )}
        </nav>

        <FiltrosAuto className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <div>
            <label htmlFor="q" className="text-sm font-medium">Buscar</label>
            <Input id="q" name="q" type="search" placeholder="Nome do fornecedor" defaultValue={q} />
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
            <label htmlFor="area" className="text-sm font-medium">Área</label>
            <Select id="area" name="area" defaultValue={sp.area ?? ""}>
              <option value="">Todas</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
              <option value="sem">Sem área</option>
            </Select>
          </div>
          <div>
            <label htmlFor="status" className="text-sm font-medium">Situação</label>
            <Select id="status" name="status" defaultValue={sp.status ?? ""}>
              <option value="">Todas</option>
              {Object.entries(STATUS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
          </div>
          <div className="flex flex-wrap gap-4 sm:col-span-2 lg:col-span-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="critico" value="1" defaultChecked={sp.critico === "1"} className="size-4" />
              Só críticos
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="reavaliar" value="60" defaultChecked={sp.reavaliar === "60"} className="size-4" />
              Reavaliar em 60 dias
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="dono" value="pendente" defaultChecked={sp.dono === "pendente"} className="size-4" />
              Dono pendente
            </label>
          </div>
        </FiltrosAuto>

        <BarraDoLote filtros={filtros} podeAgir={podeAgir} questionarios={questionarios} pessoas={donos} prazoMinimo={prazoMinimo} />

        <Card className="rola-x relative overflow-x-auto p-0">
          <table className="w-full text-sm">
            <caption className="sr-only">Lista de fornecedores</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="w-10 px-4 py-3">
                  <MarcarTodos />
                </th>
                <th scope="col" className="px-4 py-3 font-medium">Fornecedor</th>
                <th scope="col" className="px-4 py-3 font-medium">Tier</th>
                <th scope="col" className="px-4 py-3 font-medium">Maior risco</th>
                <th scope="col" className="px-4 py-3 font-medium">Decisão</th>
                <th scope="col" className="px-4 py-3 font-medium">Reavaliação</th>
                <th scope="col" className="px-4 py-3 font-medium">Próximo passo</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const open = r.vendor_risks.filter((x) => x.status !== "encerrado");
                const worst = open.reduce((m, x) => Math.max(m, x.residual_score), 0);
                const portal = (r.vendor_contacts ?? []).filter((c) => c.active);
                const entrada = entradaDe(r);
                // Fornecedor encerrado não tem próximo ciclo: só a ficha.
                const passo = r.status === "encerrado" ? { label: "Ver ficha", href: `/painel/fornecedores/${r.id}` } : passoCurto(entrada);
                const vig = entrada.vigente;
                const dias = r.next_review_at ? diasAte(hoje, r.next_review_at) : null;
                return (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="px-4 py-3 align-top">
                      <input type="checkbox" form={LOTE_FORM} name="ids" value={r.id} aria-label={`Marcar ${r.name}`} className="size-4" />
                    </td>
                    <td className="px-4 py-3">
                      <Link href={`/painel/fornecedores/${r.id}`} className="font-medium hover:underline">
                        {r.name}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span>{[r.business_areas?.name ?? "sem área", r.service_category].join(", ")}</span>
                        {r.status !== "ativo" && <span>· {STATUS[r.status]}</span>}
                        {r.is_critical && (
                          <span className="inline-flex items-center gap-1 font-medium text-warning">
                            <Star className="size-3 fill-current" aria-hidden="true" /> Crítico
                          </span>
                        )}
                        {!r.is_critical && r.critical_suggested && <span>· crítico sugerido</span>}
                        {r.is_demo && <Badge variant="outline" className="text-[10px]">demo</Badge>}
                      </div>
                      {(!r.business_owner_id || r.owner_transferred_at) && (
                        <div className="mt-0.5 text-xs">
                          {r.business_owner_id ? (
                            <span className="text-muted-foreground">Dono: {ownerName(r.business_owner_id) ?? "–"}</span>
                          ) : (
                            <span className="font-medium text-destructive">Sem dono</span>
                          )}
                          {r.owner_transferred_at && <span className="font-medium text-warning-text"> · dono transferido</span>}
                        </div>
                      )}
                      {showContacts && !portal.length && podeAgir && (
                        <div className="mt-0.5 text-xs">
                          <Link href={`/painel/fornecedores/${r.id}#contatos`} className="text-primary hover:underline">Sem contato no portal · dar acesso</Link>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.tier ? (
                        <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TIER_CLASS[r.tier])}>
                          {`Tier ${r.tier}`}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">sem tiering</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {worst > 0 ? (
                        <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_CLASS[riskLevel(worst)])}>
                          {LEVEL_LABEL[riskLevel(worst)]} <span className="tabular-nums">· {worst}</span>
                        </span>
                      ) : (
                        <span className="whitespace-nowrap text-xs text-muted-foreground">Nenhum aberto</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {entrada.excecaoPendente ? (
                        <span className="text-warning-text">Aguardando assinatura</span>
                      ) : vig ? (
                        VEREDITO_LABEL[vig.verdict] ?? vig.verdict
                      ) : (
                        <span className="text-xs text-muted-foreground">Sem decisão</span>
                      )}
                    </td>
                    <td className={cn("whitespace-nowrap px-4 py-3 tabular-nums", dias !== null && dias < 0 && "font-medium text-destructive")}>
                      {r.next_review_at && dias !== null ? (dias < 0 ? `Venceu em ${dia(r.next_review_at)}` : dias <= 30 ? (dias === 0 ? "Hoje" : dias === 1 ? "Amanhã" : `Em ${dias} dias`) : dia(r.next_review_at)) : "–"}
                    </td>
                    <td className="px-4 py-3">
                      <Link href={passo.href} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "whitespace-nowrap")}>
                        {passo.label}
                        <span className="sr-only"> · {r.name}</span>
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  {filtros !== "" ? (
                    <EmptyState
                      as="td"
                      colSpan={8}
                      icon={Building2}
                      title="Nenhum fornecedor com esses filtros"
                      description="Limpe a busca ou troque o tier para ver o inventário inteiro."
                      action={<Link href="/painel/fornecedores" className={buttonVariants({ variant: "outline", size: "sm" })}>Limpar filtros</Link>}
                    />
                  ) : (
                    <EmptyState
                      as="td"
                      colSpan={8}
                      icon={Building2}
                      title="Nenhum fornecedor no inventário"
                      description={
                        role === "admin" || role === "analyst"
                          ? "Cadastre o primeiro fornecedor. O tier é calculado na hora, a partir das respostas do cadastro."
                          : "Quem cadastra fornecedores é a equipe de risco de terceiros. Para pedir um, use Solicitações."
                      }
                      action={
                        role === "admin" || role === "analyst" ? (
                          <Link href="/painel/fornecedores/novo" className={buttonVariants({ size: "sm" })}>
                            <Plus aria-hidden="true" /> Novo fornecedor
                          </Link>
                        ) : undefined
                      }
                    />
                  )}
                </tr>
              )}
            </tbody>
          </table>
        </Card>

        {role === "admin" && (
          <ActionForm action={purgeDemo} className="flex flex-wrap items-center justify-end gap-3 text-sm text-muted-foreground">
            <span>Remove todos os fornecedores marcados como demo (fica registrado na auditoria).</span>
            <Button type="submit" variant="outline" size="sm">Limpar dados de demo</Button>
          </ActionForm>
        )}
      </div>
    </AppShell>
  );
}

/** Resultado de uma ação em lote: quantos saíram e quantos ficaram de fora (e por quê). */
function LoteMensagem({ sp }: { sp: Record<string, string | undefined> }) {
  const n = (k: string) => Math.max(0, Math.min(999, Number(sp[k] ?? 0) || 0));
  if (sp.ok !== "lote_dono" && sp.ok !== "lote_questionario") return null;
  const feitos = n("feitos");
  const partes =
    sp.ok === "lote_dono"
      ? [`Dono trocado em ${feitos} ${feitos === 1 ? "fornecedor" : "fornecedores"}. O motivo ficou na trilha de cada um.`]
      : [`Questionário enviado a ${feitos} ${feitos === 1 ? "fornecedor" : "fornecedores"}. Os contatos veem no portal ao entrar.`];
  if (n("sem_contato")) partes.push(`${n("sem_contato")} sem contato ativo no portal ficaram de fora.`);
  if (n("falhas")) partes.push(`${n("falhas") === 1 ? "1 foi recusado" : `${n("falhas")} foram recusados`} pelas regras do banco: abra a ficha para ver o motivo.`);
  return (
    <IntoView>
      <Alert variant="success" role="status">
        <CircleCheck aria-hidden="true" />
        <span>{partes.join(" ")}</span>
      </Alert>
    </IntoView>
  );
}

const VEREDITO_LABEL: Record<string, string> = {
  aprovado: "Aprovado",
  condicional_b: "Condicional B",
  condicional_a: "Condicional A",
  vetado: "Vetado",
};

/** Dias de hoje até a data (negativo = já passou). Datas do calendário, sem fuso. */
function diasAte(hojeIso: string, alvo: string): number {
  return Math.round((Date.parse(`${alvo}T12:00:00Z`) - Date.parse(`${hojeIso}T12:00:00Z`)) / 86_400_000);
}
