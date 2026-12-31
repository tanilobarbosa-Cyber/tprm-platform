import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { FilePlus2, Plus } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { AppShell } from "@/components/app/app-shell";
import { Abas } from "@/components/ui/abas";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { REQUEST_STATUS, REQUEST_STATUS_CLASS, ROLE_LABEL, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { parecidos } from "@/lib/vendors/cadastro";
import { abaInicial, abaLabel, abasDe, aberta, ACESSO, dadosPessoais, daAba, DEPENDENCIA, motivoSemTriagem, sinaisDeDadoPessoal, type AbaSolicitacao } from "@/lib/solicitacoes/lista";
import { cn } from "@/lib/utils";
import { isReadOnlyRole } from "@/lib/rbac";
import { LogoutButton } from "../LogoutButton";
import { refuseRequest, startAssessment } from "./actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Solicitações" };

type Req = {
  id: string;
  requester_id: string | null;
  area_id: string;
  vendor_name: string;
  service_description: string;
  business_need: string;
  solution_type: keyof typeof SOLUTION_TYPES | null;
  handles_personal_data: boolean | null;
  expected_start: string | null;
  access_need: string | null;
  business_crit: string | null;
  risk_help: string | null;
  decided_by: string | null;
  decided_at: string | null;
  status: string;
  decision_note: string | null;
  vendor_id: string | null;
  is_demo: boolean;
  created_at: string;
};
type Member = { user_id: string; display_name: string; role: string; area_id: string | null };
type Area = { id: string; name: string; manager_id: string | null };
type Existente = { id: string; name: string; status: string; created_at: string };

const fmt = (d: string | null) => (d ? dia(d) : "–");

/**
 * Solicitações (UX-17b, página 11 do desenho): abas Para triar, Minhas, Aceitas e Recusadas,
 * lista à esquerda e o pedido aberto à direita, com aviso de cadastro parecido e as duas saídas
 * da triagem. O formulário saiu desta tela e foi para /painel/solicitacoes/nova (página 12).
 */
export default async function SolicitacoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, userId, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";
  const readOnly = isReadOnlyRole(role);

  // RLS: staff see every request; everyone else sees only their own.
  const [{ data: reqData }, { data: areaData }, { data: memberData }, { data: vendorData }] = await Promise.all([
    supabase.from("vendor_requests").select("*").order("created_at", { ascending: false }).limit(200),
    supabase.from("business_areas").select("id, name, manager_id").order("name"),
    supabase.rpc("list_members"),
    staff
      ? supabase.from("vendors").select("id, name, status, created_at").order("name").limit(1000)
      : Promise.resolve({ data: [] as Existente[] }),
  ]);
  const requests = (reqData ?? []) as Req[];
  const areas = (areaData ?? []) as Area[];
  const members = (memberData ?? []) as Member[];
  const vendors = (vendorData ?? []) as Existente[];
  const pessoa = (uid: string | null) => members.find((m) => m.user_id === uid);
  const nomeDe = (uid: string | null) => pessoa(uid)?.display_name ?? "–";
  const areaDe = (id: string) => areas.find((a) => a.id === id);

  /** Mesma regra do banco (migração 004): quem pede é o dono se tiver papel de dono; senão, o gestor da área. */
  const donoDe = (r: Req) => {
    const quem = pessoa(r.requester_id);
    if (quem?.role === "risk_owner") return quem.display_name;
    const gestor = areaDe(r.area_id)?.manager_id;
    return gestor ? `${nomeDe(gestor)} (gestor da área)` : "Gestor da área, ainda sem nome";
  };

  const abas = abasDe(staff, readOnly);
  const inicial = abaInicial(sp.aba, staff, readOnly);
  const linhas = Object.fromEntries(abas.map((a) => [a, daAba(requests, a, userId)])) as Record<AbaSolicitacao, Req[]>;

  const tabela = (aba: AbaSolicitacao, sel: Req | undefined) => (
    <Card className="rola-x relative overflow-x-auto p-4">
      <table className="w-full text-sm">
        <caption className="sr-only">Solicitações: {abaLabel(aba, readOnly)}</caption>
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Fornecedor</th>
            <th scope="col" className="py-2 pr-3 font-medium">Área</th>
            <th scope="col" className="py-2 pr-3 font-medium">Dados pessoais</th>
            <th scope="col" className="py-2 pr-3 font-medium">Início</th>
            <th scope="col" className="py-2 font-medium">Pediu em</th>
          </tr>
        </thead>
        <tbody>
          {linhas[aba].map((r) => {
            const ativo = sel?.id === r.id;
            return (
              <tr key={r.id} className={cn("border-b align-top last:border-0", ativo && "bg-primary/5")}>
                <td className="py-3 pr-3">
                  <Link
                    href={`?aba=${aba}&id=${r.id}`}
                    aria-current={ativo ? "true" : undefined}
                    className="font-medium text-foreground underline-offset-2 hover:underline"
                  >
                    {r.vendor_name}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {r.solution_type ? SOLUTION_TYPES[r.solution_type] : "Tipo não informado"}
                  </span>
                  {aba !== "triar" && (
                    <span className={cn("mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", REQUEST_STATUS_CLASS[r.status])}>
                      {REQUEST_STATUS[r.status]}
                    </span>
                  )}
                </td>
                <td className="py-3 pr-3">{areaDe(r.area_id)?.name ?? "–"}</td>
                <td className="py-3 pr-3">{dadosPessoais(r.handles_personal_data)}</td>
                <td className="whitespace-nowrap py-3 pr-3">{fmt(r.expected_start)}</td>
                <td className="whitespace-nowrap py-3">{fmt(r.created_at)}</td>
              </tr>
            );
          })}
          {linhas[aba].length === 0 && (
            <tr>
              <EmptyState
                as="td"
                colSpan={5}
                icon={FilePlus2}
                title={aba === "triar" ? (readOnly ? "Nenhuma sem resposta" : "Nada para triar") : "Nenhuma solicitação nesta aba"}
                description={
                  aba === "minhas"
                    ? "Quando você pedir a contratação de um fornecedor, o pedido aparece aqui com a situação."
                    : "Quando uma área pedir a contratação de um fornecedor, o pedido aparece aqui."
                }
              />
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );

  const detalhe = (r: Req) => {
    const iguais = staff && r.status === "enviada" ? parecidos(r.vendor_name, vendors, 1) : [];
    const repetidas = staff && r.status === "enviada" ? parecidos(r.vendor_name, requests.filter((x) => x.id !== r.id && x.status === "enviada").map((x) => ({ id: x.id, name: x.vendor_name }))) : [];
    const sinais = r.handles_personal_data === false ? sinaisDeDadoPessoal(r.service_description, r.business_need) : [];
    const semTriagem = motivoSemTriagem(role, r.requester_id, userId);
    const semDono = pessoa(r.requester_id)?.role !== "risk_owner" && !areaDe(r.area_id)?.manager_id;
    return (
      <Card className="h-fit space-y-4 p-5">
        <div>
          <h2 className="text-lg font-semibold">{r.vendor_name}</h2>
          <span className={cn("mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium", REQUEST_STATUS_CLASS[r.status])}>
            {REQUEST_STATUS[r.status]}
          </span>
        </div>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">O que vai fazer</dt>
            <dd className="mt-0.5 font-medium">{r.service_description}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Por que precisamos</dt>
            <dd className="mt-0.5 font-medium">{r.business_need}</dd>
          </div>
        </dl>
        {/* Grade em <dl> própria: dentro de <dl>, uma <div> só pode envolver um par dt/dd (axe). */}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Quem pediu</dt>
              <dd className="mt-0.5 font-medium">{nomeDe(r.requester_id)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Dono de negócio</dt>
              <dd className="mt-0.5 font-medium">{donoDe(r)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Acesso</dt>
              <dd className="mt-0.5 font-medium">{r.access_need ? ACESSO[r.access_need] : "Não sei"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Quanto o negócio depende</dt>
              <dd className="mt-0.5 font-medium">{r.business_crit ? DEPENDENCIA[r.business_crit] : "Não sei"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Risco que ajuda a tratar</dt>
              <dd className="mt-0.5 font-medium">{r.risk_help ?? "Não informado"}</dd>
            </div>
          {r.decided_at && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Triagem</dt>
              <dd className="mt-0.5 font-medium">{nomeDe(r.decided_by)}, em {dia(r.decided_at)}</dd>
            </div>
          )}
          {r.status === "recusada" && r.decision_note && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Motivo da recusa</dt>
              <dd className="mt-0.5 font-medium">{r.decision_note}</dd>
            </div>
          )}
        </dl>

        {sinais.length > 0 && (
          <Alert variant="warning">
            O pedido diz que não trata dados pessoais, mas o texto cita {sinais.join(", ")}. {staff ? "Confira ao classificar o fornecedor." : ""}
          </Alert>
        )}
        {repetidas.length > 0 && (
          <Alert variant="warning">
            {repetidas.length === 1 ? "Há outro pedido aberto com nome parecido" : "Há outros pedidos abertos com nome parecido"}: {repetidas.map((x) => x.name).join(", ")}.
          </Alert>
        )}

        {iguais.map((v) => (
          <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
            <div>
              <p className="font-semibold">Parece com um cadastro existente</p>
              <p className="text-xs text-muted-foreground">
                {v.name}, cadastrado em {dia(v.created_at)}
              </p>
            </div>
            <Link href={`/painel/fornecedores/${v.id}`} className="font-medium text-primary underline underline-offset-2">
              Comparar<span className="sr-only"> com {v.name}</span>
            </Link>
          </div>
        ))}

        {r.status === "em_avaliacao" && r.vendor_id && (
          <Link href={`/painel/fornecedores/${r.vendor_id}`} className="inline-block font-medium text-primary underline underline-offset-2">
            Ver o fornecedor
          </Link>
        )}
        {r.status === "enviada" && !staff && (
          <p className="text-sm text-muted-foreground">
            {readOnly ? "Ainda sem resposta da equipe de risco de terceiros." : "A equipe de risco de terceiros vai conferir o pedido. Você recebe um aviso se ele for recusado."}
          </p>
        )}
        {r.status === "enviada" && staff && semTriagem && <p className="text-sm text-muted-foreground">{semTriagem}</p>}
        {r.status === "enviada" && staff && semDono && (
          <Alert variant="warning">
            A área {areaDe(r.area_id)?.name ?? "escolhida"} está sem gestor, então o fornecedor nasceria sem dono de negócio. Defina o gestor em{" "}
            <Link href="/painel/areas" className="underline underline-offset-2">Áreas e pessoas</Link> antes de aceitar.
          </Alert>
        )}
        {r.status === "enviada" && staff && !semTriagem && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <ActionForm action={startAssessment.bind(null, r.id)}>
                <Button type="submit">Aceitar e cadastrar</Button>
              </ActionForm>
              <details className="group">
                <summary className="inline-flex h-10 cursor-pointer list-none items-center rounded-md border px-4 text-sm font-medium hover:bg-muted">
                  Recusar com motivo
                </summary>
                <ActionForm action={refuseRequest.bind(null, r.id)} className="mt-3 w-full space-y-2">
                  <Label htmlFor={`motivo-${r.id}`}>Motivo da recusa</Label>
                  <Textarea id={`motivo-${r.id}`} name="decision_note" required minLength={10} maxLength={1000} aria-describedby={`motivo-ajuda-${r.id}`} />
                  <p id={`motivo-ajuda-${r.id}`} className="text-xs text-muted-foreground">
                    Pelo menos 10 letras. Quem pediu recebe o motivo no aviso.
                  </p>
                  <Button type="submit" variant="outline">Confirmar a recusa</Button>
                </ActionForm>
              </details>
            </div>
            <p className="text-xs text-muted-foreground">Aceitar cria o fornecedor em due diligence, com o dono de negócio acima. O próximo passo é classificar o fornecedor.</p>
          </div>
        )}
      </Card>
    );
  };

  const paineis: Record<string, ReactNode> = Object.fromEntries(
    abas.map((a) => {
      const sel = aberta(linhas[a], a === inicial ? sp.id : undefined);
      return [
        a,
        <div key={a} className={cn("grid items-start gap-4", sel && "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]")}>
          {tabela(a, sel)}
          {sel && detalhe(sel)}
        </div>,
      ];
    }),
  );

  return (
    <AppShell active="/painel/solicitacoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Solicitações" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Solicitações</h1>
            <p className="mt-1 text-sm text-muted-foreground">Pedidos de contratação de fornecedores novos.</p>
          </div>
          {/* UX-1, item 8: papel só leitura (auditor) não vê o botão; o banco recusaria (block_visitor_writes). */}
          {!readOnly && (
            <Link
              href="/painel/solicitacoes/nova"
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="size-4" aria-hidden />
              Nova solicitação
            </Link>
          )}
        </div>

        <FlashMessage ok={sp.ok} />

        {/* key: depois de aceitar, recusar ou enviar, a ação manda para outra aba; sem remontar, a aba aberta não mudaria. */}
        <Abas
          key={`${sp.aba ?? ""}-${sp.id ?? ""}`}
          label="Solicitações"
          inicial={inicial}
          abas={abas.map((a) => ({ id: a, label: abaLabel(a, readOnly), count: a === "triar" ? linhas.triar.length : undefined }))}
          paineis={paineis}
        />
      </div>
    </AppShell>
  );
}
