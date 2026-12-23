import { ReadOnlyNotice } from "@/components/app/read-only-notice";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Abas } from "@/components/ui/abas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "../LogoutButton";
import { createArea, deactivateMember, resetMemberMfa, setAreaManager, setMemberArea } from "./actions";
import { dia, hojeISO } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { plural } from "@/lib/plural";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Áreas e pessoas" };

type Area = { id: string; name: string; manager_id: string | null; manager_change_reason: string | null; manager_changed_at: string | null };
type Member = { user_id: string; display_name: string; role: string; area_id: string | null; is_active: boolean };
type Acesso = { user_id: string; last_sign_in_at: string | null; has_app: boolean; asked_help: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const editar = "inline-flex h-9 items-center rounded-md border bg-background px-3 text-sm font-medium hover:bg-accent";

/** "Hoje", "Ontem" ou a data (horário de Brasília). */
function ultimoAcesso(v: string | null): string {
  if (!v) return "Nunca entrou";
  const d = dia(v);
  if (d === dia(new Date())) return "Hoje";
  const ontem = new Date(`${hojeISO()}T12:00:00-03:00`);
  ontem.setDate(ontem.getDate() - 1);
  return d === dia(ontem) ? "Ontem" : d;
}

/**
 * Áreas e pessoas (UX-15c, item 32; página 37 do desenho): leitura primeiro. Só o administrador
 * vê "Editar", que abre um painel ao lado com a área da pessoa, o app autenticador (liberar um novo,
 * migração 085) e o desligamento com o que passa para o gestor. O papel não muda por aqui, de propósito.
 */
export default async function AreasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, userId, name, role } = await requireStaff();
  const admin = role === "admin";

  const [{ data: areaData }, { data: memberData }, { data: vendorData }, { data: riskData }, { data: acessoData }] =
    await Promise.all([
      supabase.from("business_areas").select("id, name, manager_id, manager_change_reason, manager_changed_at").order("name"),
      supabase.rpc("list_members"),
      supabase.from("vendors").select("area_id, business_owner_id"),
      admin ? supabase.from("vendor_risks").select("risk_owner_id").neq("status", "encerrado") : Promise.resolve({ data: [] }),
      admin ? supabase.rpc("member_access_info") : Promise.resolve({ data: [] }),
    ]);
  const areas = (areaData ?? []) as Area[];
  const members = (memberData ?? []) as Member[];
  const vendors = (vendorData ?? []) as { area_id: string | null; business_owner_id: string | null }[];
  const risks = (riskData ?? []) as { risk_owner_id: string | null }[];
  const acessos = (acessoData ?? []) as Acesso[];
  const owners = members.filter((m) => m.role === "risk_owner" && m.is_active);
  const memberName = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name;
  const areaName = (id: string | null) => areas.find((a) => a.id === id)?.name;

  // Painel de edição: só admin, e só pelo id que existe na lista (nada vem da URL sem conferir).
  const pessoa = admin && sp.pessoa && UUID.test(sp.pessoa) ? members.find((m) => m.user_id === sp.pessoa) : undefined;
  const areaSel = admin && sp.area ? (sp.area === "nova" ? "nova" : areas.find((a) => a.id === sp.area)) : undefined;
  const aba = sp.aba ?? (areaSel ? "areas" : "pessoas");
  const semArea = members.filter((m) => m.is_active && !m.area_id && m.role === "risk_owner").length;

  const tabelaPessoas = (
    <Card className="rola-x relative overflow-x-auto p-5">
      <table className="w-full text-sm">
        <caption className="sr-only">Pessoas, papéis e áreas</caption>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Pessoa</th>
            <th scope="col" className="py-2 pr-3 font-medium">Papel</th>
            <th scope="col" className="py-2 pr-3 font-medium">Área</th>
            <th scope="col" className="py-2 pr-3 font-medium">Dono de</th>
            {admin && <th scope="col" className="py-2 pr-3 font-medium">Último acesso</th>}
            {admin && <th scope="col" className="py-2 font-medium"><span className="sr-only">Ações</span></th>}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => {
            const owns = vendors.filter((v) => v.business_owner_id === m.user_id).length;
            const acesso = acessos.find((a) => a.user_id === m.user_id);
            const pediu = Boolean(acesso?.asked_help);
            return (
              <tr key={m.user_id} className={"border-b last:border-0 " + (pessoa?.user_id === m.user_id ? "bg-accent/60" : "")}>
                <td className="py-2.5 pr-3">
                  <span className="font-medium">{m.display_name}</span>
                  {!m.is_active && <Badge variant="outline" className="ml-2">desativada</Badge>}
                  {pediu && <Badge className="ml-2">pediu ajuda no acesso</Badge>}
                </td>
                <td className="py-2.5 pr-3">{ROLE_LABEL[m.role] ?? m.role}</td>
                <td className="py-2.5 pr-3">{areaName(m.area_id) ?? "Sem área"}</td>
                <td className="py-2.5 pr-3 tabular-nums">{m.role === "risk_owner" ? plural(owns, "fornecedor", "fornecedores") : "não pode ser dono"}</td>
                {admin && <td className="py-2.5 pr-3">{ultimoAcesso(acesso?.last_sign_in_at ?? null)}</td>}
                {admin && (
                  <td className="py-2.5 text-right">
                    {m.is_active ? (
                      <a href={`/painel/areas?aba=pessoas&pessoa=${m.user_id}#editar`} className={editar} aria-label={`Editar ${m.display_name}`}>
                        Editar
                      </a>
                    ) : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );

  const painelPessoa = pessoa && (
    <Card id="editar" className="space-y-5 p-5" aria-labelledby="editar-titulo">
      <div>
        <h2 id="editar-titulo" className="text-lg font-semibold">{pessoa.display_name}</h2>
        <p className="text-sm text-muted-foreground">
          {ROLE_LABEL[pessoa.role] ?? pessoa.role}. O papel não muda por aqui, de propósito.
        </p>
      </div>

      <ActionForm action={setMemberArea.bind(null, pessoa.user_id)} className="space-y-2">
        <Label htmlFor="area_id">Área</Label>
        <Select id="area_id" name="area_id" defaultValue={pessoa.area_id ?? ""}>
          <option value="">Sem área</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </Select>
        <p className="text-xs text-muted-foreground">Trocar a área muda na hora o que um dono de risco vê.</p>
        <Button type="submit" variant="outline" size="sm">Salvar área</Button>
      </ActionForm>

      {pessoa.user_id !== userId && (
        <ActionForm action={resetMemberMfa.bind(null, pessoa.user_id)} className="space-y-2 border-t pt-4">
          <h3 className="font-semibold">App autenticador</h3>
          <p className="text-sm">
            {acessos.find((a) => a.user_id === pessoa.user_id)?.has_app ? "Tem app cadastrado." : "Ainda não cadastrou o app."}
            {acessos.find((a) => a.user_id === pessoa.user_id)?.asked_help && " Pediu ajuda: perdeu o app e não tem reserva."}
          </p>
          <p className="text-xs text-muted-foreground">
            Libere só depois de confirmar quem é a pessoa por outro canal (vídeo, telefone conhecido ou o gestor). Os apps
            dela são apagados, as sessões dela se encerram, e no próximo login ela cadastra um app novo. Fica na trilha.
          </p>
          <Label htmlFor="motivo_app">Como você confirmou quem é</Label>
          <Input id="motivo_app" name="reason" required minLength={10} maxLength={500} placeholder="Ex.: chamada de vídeo com a pessoa e o gestor" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="size-4" /> Confirmei quem é a pessoa
          </label>
          <Button type="submit" variant="outline" size="sm">Liberar novo app</Button>
        </ActionForm>
      )}

      {pessoa.user_id !== userId && (
        <ActionForm action={deactivateMember.bind(null, pessoa.user_id)} className="space-y-2 border-t pt-4">
          <h3 className="font-semibold">Desativar {pessoa.display_name}?</h3>
          <p className="text-sm">O acesso acaba na hora. Estes itens passam para o gestor da área:</p>
          <ul className="list-disc pl-5 text-sm">
            <li>{plural(vendors.filter((v) => v.business_owner_id === pessoa.user_id).length, "fornecedor", "fornecedores")}</li>
            <li>{plural(risks.filter((r) => r.risk_owner_id === pessoa.user_id).length, "risco aberto", "riscos abertos")}</li>
            {areas
              .filter((a) => a.manager_id === pessoa.user_id)
              .map((a) => (
                <li key={a.id}>a área {a.name} fica sem gestor</li>
              ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Quem recebe:{" "}
            {(() => {
              // O desligamento tira a pessoa de gestora antes de transferir: se ela gere a própria área, ninguém recebe.
              const gestor = areas.find((a) => a.id === pessoa.area_id)?.manager_id ?? null;
              return gestor && gestor !== pessoa.user_id
                ? memberName(gestor)
                : "ninguém, porque a área fica sem gestor. Os fornecedores ficam sem dono, marcados para confirmação";
            })()}
            .
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="size-4" /> Confirmo
          </label>
          <Button type="submit" variant="destructive" size="sm">Desativar e transferir</Button>
        </ActionForm>
      )}

      <a href="/painel/areas?aba=pessoas" className="block text-sm font-medium text-primary-text underline underline-offset-4">
        Fechar
      </a>
    </Card>
  );

  const tabelaAreas = (
    <Card className="rola-x relative overflow-x-auto p-5">
      <table className="w-full text-sm">
        <caption className="sr-only">Áreas de negócio e gestores</caption>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3 font-medium">Área</th>
            <th scope="col" className="py-2 pr-3 font-medium">Gestor (dono reserva)</th>
            <th scope="col" className="py-2 pr-3 font-medium">Fornecedores</th>
            <th scope="col" className="py-2 pr-3 font-medium">Sem dono</th>
            {admin && <th scope="col" className="py-2 font-medium"><span className="sr-only">Ações</span></th>}
          </tr>
        </thead>
        <tbody>
          {areas.map((a) => {
            const inArea = vendors.filter((v) => v.area_id === a.id);
            const noOwner = inArea.filter((v) => !v.business_owner_id).length;
            return (
              <tr key={a.id} className={"border-b last:border-0 " + (areaSel !== "nova" && areaSel?.id === a.id ? "bg-accent/60" : "")}>
                <td className="py-2.5 pr-3 font-medium">{a.name}</td>
                <td className="py-2.5 pr-3">
                  {memberName(a.manager_id) ?? <span className="text-destructive">Sem gestor</span>}
                  {a.manager_changed_at && a.manager_change_reason && (
                    <span className="mt-1 block max-w-80 text-xs text-muted-foreground">
                      {dia(a.manager_changed_at)}: {a.manager_change_reason}
                    </span>
                  )}
                </td>
                <td className="py-2.5 pr-3 tabular-nums">{inArea.length}</td>
                <td className="py-2.5 pr-3 tabular-nums">
                  {noOwner > 0 ? <span className="font-medium text-destructive">{noOwner}</span> : "0"}
                </td>
                {admin && (
                  <td className="py-2.5 text-right">
                    <a href={`/painel/areas?aba=areas&area=${a.id}#editar`} className={editar} aria-label={`Editar a área ${a.name}`}>
                      Editar
                    </a>
                  </td>
                )}
              </tr>
            );
          })}
          {areas.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-muted-foreground">Nenhuma área ainda.</td>
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );

  const painelArea =
    areaSel === "nova" ? (
      <Card id="editar" className="space-y-3 p-5" aria-labelledby="editar-titulo">
        <h2 id="editar-titulo" className="text-lg font-semibold">Nova área</h2>
        <ActionForm action={createArea} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="area-name">Nome</Label>
            <Input id="area-name" name="name" required minLength={2} maxLength={100} placeholder="Ex.: Logística" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="area-manager">Gestor</Label>
            <Select id="area-manager" name="manager_id" defaultValue="">
              <option value="">Definir depois</option>
              {owners.map((m) => (
                <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
              ))}
            </Select>
          </div>
          <Button type="submit">Criar área</Button>
        </ActionForm>
        <a href="/painel/areas?aba=areas" className="block text-sm font-medium text-primary-text underline underline-offset-4">Fechar</a>
      </Card>
    ) : areaSel ? (
      <Card id="editar" className="space-y-3 p-5" aria-labelledby="editar-titulo">
        <h2 id="editar-titulo" className="text-lg font-semibold">{areaSel.name}</h2>
        <ActionForm action={setAreaManager.bind(null, areaSel.id)} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="manager_id">Gestor (dono reserva)</Label>
            <Select id="manager_id" name="manager_id" defaultValue={areaSel.manager_id ?? ""}>
              <option value="">Sem gestor</option>
              {owners.map((m) => (
                <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reason">Motivo da troca</Label>
            <Input id="reason" name="reason" required minLength={10} maxLength={500} placeholder="Ex.: novo gestor de Compras desde dezembro" />
          </div>
          <p className="text-xs text-muted-foreground">O gestor vê os fornecedores da área e herda tudo de quem for desativado.</p>
          <Button type="submit">Salvar gestor</Button>
        </ActionForm>
        <a href="/painel/areas?aba=areas" className="block text-sm font-medium text-primary-text underline underline-offset-4">Fechar</a>
      </Card>
    ) : null;

  const comPainel = (tabela: React.ReactNode, painel: React.ReactNode) =>
    painel ? (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {tabela}
        {painel}
      </div>
    ) : (
      tabela
    );

  return (
    <AppShell active="/painel/areas" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Áreas e pessoas" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Áreas e pessoas</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Quem responde por cada área e o que cada pessoa pode fazer. O gestor da área é o dono reserva: assume
              fornecedores sem dono e herda tudo de quem é desativado.
            </p>
          </div>
          {admin && (
            <a href="/painel/areas?aba=areas&area=nova#editar" className={editar}>
              Nova área
            </a>
          )}
        </div>

        <ReadOnlyNotice role={role} />
        <FlashMessage ok={sp.ok} />
        {admin && semArea > 0 && (
          <p role="note" className="text-sm">
            {plural(semArea, "dono de risco está", "donos de risco estão")} sem área e não {semArea === 1 ? "vê" : "veem"} fornecedor nenhum.
          </p>
        )}

        <Abas
          label="Áreas e pessoas"
          inicial={aba}
          abas={[
            { id: "pessoas", label: "Pessoas", count: members.length },
            { id: "areas", label: "Áreas", count: areas.length },
          ]}
          paineis={{
            pessoas: comPainel(tabelaPessoas, painelPessoa),
            areas: comPainel(tabelaAreas, painelArea),
          }}
        />
        <p className="text-xs text-muted-foreground">
          Papéis são definidos pelo dono da plataforma, fora da tela. Numa empresa real, áreas e gestores viriam do provedor
          de identidade (SCIM). Aqui o administrador mantém, só com dados fictícios.
        </p>
      </div>
    </AppShell>
  );
}
