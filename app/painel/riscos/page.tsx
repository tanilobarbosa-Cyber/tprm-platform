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
import { filtrarRiscos, filtroDaUrl, filtroNaUrl, temFiltro } from "@/lib/riscos/filtro";
import { FiltrosAuto } from "@/components/vendors/filtros-auto";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/field";
import { ABAS_RISCOS, cartoes, naAba, proximoPasso, seloRenovado, textoResposta, type AbaRiscos } from "@/lib/riscos/lista";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Registro de riscos" };

type Row = {
  id: string;
  code: string;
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
  vezes_aceito?: number;
  has_plan: boolean | null;
  vendor_area_id: string | null;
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
      "id, code, source, source_ref, vendor_id, vendor_name, vendor_is_critical, title, category, inherent_score, residual_score, residual_level, response, status, risk_owner_id, due_date, next_review_at, is_demo, acceptance_status, acceptance_valid_until, last_closed_acceptance_status, appetite, above_appetite, vendor_area_id, has_plan",
    )
    .order("residual_score", { ascending: false })
    .order("title");

  const { data, error } = await query;
  if (error) console.error("[risks] register", error.message);
  const todos = (data ?? []) as Row[];

  // "Aceito N vezes" (UX-17g7): aceites aprovados alguma vez, contados no histórico (mesma RLS).
  const { data: aceitesData } = await supabase
    .from("risk_acceptances")
    .select("risk_id")
    .in("status", ["aprovado", "vencido", "invalidado"])
    .not("decided_at", "is", null)
    .limit(5000);
  const vezes = new Map<string, number>();
  for (const a of (aceitesData ?? []) as { risk_id: string }[]) vezes.set(a.risk_id, (vezes.get(a.risk_id) ?? 0) + 1);
  for (const r of todos) r.vezes_aceito = vezes.get(r.id) ?? 0;

  const [{ data: memberData }, { data: areaData }] = await Promise.all([
    supabase.rpc("list_members"),
    supabase.from("business_areas").select("id, name").order("name"),
  ]);
  const members = (memberData ?? []) as { user_id: string; display_name: string; area_id: string | null }[];
  const areas = (areaData ?? []) as { id: string; name: string }[];
  const ownerName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name;

  // Item 105: os filtros valem para os cartões, as abas e o CSV ao mesmo tempo.
  const filtro = filtroDaUrl(sp, Object.keys(RISK_CATEGORIES));
  const rows = filtrarRiscos(todos, filtro, new Map(members.map((m) => [m.user_id, m.area_id])));
  const filtrando = temFiltro(filtro);
  const donos = members.filter((m) => todos.some((r) => r.risk_owner_id === m.user_id));
  const assuntos = Object.entries(RISK_CATEGORIES).filter(([k]) => todos.some((r) => r.category === k));
  const cartao = (aba: AbaRiscos) => filtroNaUrl(filtro, { aba });

  const hoje = hojeISO();
  const c = cartoes(rows, hoje);
  const inicial = ABAS_RISCOS.some((a) => a.id === sp.aba) ? (sp.aba as AbaRiscos) : sp.apetite === "acima" ? "acima" : "abertos";
  const daAba = (aba: AbaRiscos) => rows.filter((r) => naAba(aba, r, hoje));
  const vazio: Record<AbaRiscos, string> = {
    abertos: "Nenhum risco aberto.",
    acima: "Nenhum risco acima do apetite.",
    aceitos: "Nenhum risco aceito com carta valendo hoje.",
    acao: "Nenhum risco pedindo ação: todos têm dono, plano, prazo e revisão em dia.",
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
                  <Link href={`/painel/riscos/${r.id}`} className="inline-block min-h-6 font-medium hover:underline">
                    {r.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    <span className="whitespace-nowrap font-medium">{r.code}</span> ·{" "}
                    {r.vendor_id && r.vendor_name ? (
                      <Link href={`/painel/fornecedores/${r.vendor_id}?aba=riscos`} className="underline-offset-2 hover:underline">
                        {r.vendor_name}
                      </Link>
                    ) : (
                      (r.vendor_name ?? r.source_ref ?? RISK_CATEGORIES[r.category] ?? r.category)
                    )}
                    {r.vendor_is_critical && ", crítico"}
                    {dono ? ` · Dono: ${dono}` : r.risk_owner_id ? "" : " · Sem dono"}
                    {seloRenovado(r) && (
                      <Badge variant="warning" className="ml-2 align-middle text-[10px]">
                        {seloRenovado(r)}
                      </Badge>
                    )}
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
                    aria-label={`${passo.label}: ${r.code}, ${r.title}`}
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
          <a href={`/painel/riscos/csv${filtroNaUrl(filtro)}`} className={buttonVariants({ variant: "outline" })}>
            Exportar CSV
          </a>
        </div>

        <div className="space-y-2">
          <FiltrosAuto label="Filtrar riscos" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr] [&>*]:min-w-0">
            <input type="hidden" name="aba" defaultValue={sp.aba ?? ""} />
            <div>
              <label htmlFor="q" className="text-sm font-medium">Buscar</label>
              <Input id="q" name="q" type="search" placeholder="Número, risco ou fornecedor" defaultValue={filtro.q} />
            </div>
            <div>
              <label htmlFor="dono" className="text-sm font-medium">Dono</label>
              <Select id="dono" name="dono" defaultValue={filtro.dono}>
                <option value="">Todos</option>
                {donos.map((m) => (
                  <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                ))}
                <option value="sem">Sem dono</option>
              </Select>
            </div>
            <div>
              <label htmlFor="area" className="text-sm font-medium">Área</label>
              <Select id="area" name="area" defaultValue={filtro.area}>
                <option value="">Todas</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
                <option value="sem">Sem área</option>
              </Select>
            </div>
            <div>
              <label htmlFor="assunto" className="text-sm font-medium">Assunto</label>
              <Select id="assunto" name="assunto" defaultValue={filtro.assunto}>
                <option value="">Todos</option>
                {assuntos.map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </Select>
            </div>
          </FiltrosAuto>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <p role="status" className="text-sm text-muted-foreground">
            {filtrando && `Filtrando: ${rows.length} de ${todos.length} riscos.`}
          </p>
          {filtrando && (
            <Link href={sp.aba ? `/painel/riscos?aba=${inicial}` : "/painel/riscos"} className="inline-block text-sm font-medium text-primary-text underline underline-offset-2">
              Limpar filtros
            </Link>
          )}
          </div>
        </div>

        {/* Pedido do Tanilo (22/12) e card de 23/12/2026: os números grandes ao abrir; cada cartão abre a aba. */}
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
            <Cartao href={cartao("abertos")} label="Abertos" valor={c.abertos} nota={c.aceitos ? `${c.aceitos} com aceite valendo` : undefined} />
            <Cartao href={cartao("acima")} label="Acima do apetite" valor={c.acima} destaque={c.acima > 0} nota="Sem aceite valendo: pedem tratamento ou aceite" />
            <Cartao
              href={cartao("aceitos")}
              label="Aceitos com carta"
              valor={c.aceitos}
              nota={`${c.renovados} ${c.renovados === 1 ? "aceito" : "aceitos"} 2 vezes ou mais${c.vencemLogo ? `, ${c.vencemLogo} vence${c.vencemLogo === 1 ? "" : "m"} em 30 dias` : ""}`}
              alerta={c.renovados > 0}
            />
            <Cartao href={cartao("acao")} label="Pedem ação" valor={c.acao} alerta={c.acao > 0} nota="Sem dono, sem plano, sem prazo ou com prazo, revisão ou aceite vencido" />
          </div>
        <Abas
          label="Riscos"
          inicial={inicial}
          abas={ABAS_RISCOS.map((a) => ({ id: a.id, label: a.label, count: daAba(a.id).length }))}
          paineis={Object.fromEntries(
            ABAS_RISCOS.map((a) => [
              a.id,
              <Card key={a.id} className="rola-x relative overflow-x-auto p-5">
                {tabela(daAba(a.id), filtrando ? "Nenhum risco com estes filtros nesta aba." : vazio[a.id])}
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

function Cartao({ href, label, valor, nota, destaque, alerta }: { href: string; label: string; valor: number; nota?: string; destaque?: boolean; alerta?: boolean }) {
  // <a>, não Link: a mesma rota com outra ?aba= precisa recarregar para a aba abrir (padrão da UX-17g2).
  return (
    <a
      href={href}
      className={cn(
        "block rounded-xl border bg-card p-4 transition-colors hover:bg-muted/40 focus-visible:outline-2",
        destaque && "border-destructive/40 bg-destructive/5",
      )}
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-3xl font-semibold tabular-nums", destaque && "text-destructive", alerta && "text-warning-text")}>{valor}</p>
      {nota && <p className="mt-1 text-xs text-muted-foreground">{nota}</p>}
    </a>
  );
}
