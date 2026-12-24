import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { MensagemConvite } from "@/components/app/mensagem-convite";
import { Abas } from "@/components/ui/abas";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FlashMessage } from "@/components/vendors/flash";
import { conviteValeAte, dia, faltam, ultimoAcesso } from "@/lib/datas";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { abaDosVisitantes, separarVisitantes, type Visitor } from "@/lib/visitantes";
import { LogoutButton } from "../LogoutButton";
import { inviteVisitor, setVisitorAccess } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Visitantes da demo" };

type Convite = { id: string; email: string; access_days: number; created_at: string };

const th = "py-2 pr-3 font-medium";
const td = "py-2.5 pr-3 align-top";

function Pessoa({ v }: { v: Visitor }) {
  return (
    <td className={td + " min-w-40"}>
      <span className="block font-medium">{v.display_name}</span>
      <span className="block break-all text-xs text-muted-foreground">{v.email}</span>
    </td>
  );
}

function Tabela({ titulo, colunas, children }: { titulo: string; colunas: string[]; children: React.ReactNode }) {
  return (
    <Card className="rola-x relative overflow-x-auto p-5">
      <table className="w-full text-sm">
        <caption className="sr-only">{titulo}</caption>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            {colunas.map((c) => (
              <th key={c} scope="col" className={th}>{c}</th>
            ))}
            <th scope="col" className="py-2 font-medium"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </Card>
  );
}

/** Renovar pede os dias na própria janela. A `key` fecha a janela quando o prazo muda. */
function Renovar({ v, rotulo }: { v: Visitor; rotulo: string }) {
  const id = `dias-${v.invited_at}`;
  return (
    <ActionForm key={`${v.status}-${v.access_expires_at}`} action={setVisitorAccess.bind(null, v.email)}>
      <ConfirmSubmit
        label={<>{rotulo}<span className="sr-only"> {v.display_name}</span></>}
        title={`${rotulo} o acesso de ${v.display_name}?`}
        consequence={
          <>
            <p>O prazo novo conta a partir de agora e troca o anterior. A pessoa continua sem alterar nada.</p>
            <Label htmlFor={id} className="mt-4 block text-foreground">Dias de acesso (1 a 30)</Label>
            <Input id={id} name="days" type="number" min={1} max={30} defaultValue={14} required className="mt-1.5 w-28" />
          </>
        }
        confirmLabel={`${rotulo} acesso`}
        variant="outline"
        size="sm"
      />
    </ActionForm>
  );
}

/**
 * Visitantes da demo (página 38 do desenho, UX-17h5): três abas (com acesso, convites, encerrados),
 * convite pronto para copiar ao lado, e "Encerrar" pede confirmação. Só o administrador, conferido
 * de novo no banco (invite_visitor e extend_visitor). Nome e e-mail nunca vão para o endereço.
 */
export default async function VisitorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const admin = role === "admin";
  const [{ data }, { data: conviteData }] = admin
    ? await Promise.all([
        supabase.rpc("list_visitors"),
        supabase.from("visitor_invites").select("id, email, access_days, created_at").is("used_at", null),
      ])
    : [{ data: [] }, { data: [] }];
  const { acesso, convites, encerrados } = separarVisitantes((data ?? []) as Visitor[]);
  const abertos = (conviteData ?? []) as Convite[];
  const conviteDe = (v: Visitor) => abertos.find((c) => c.email === v.email);

  const aba = abaDosVisitantes(sp.aba);
  const convidar = admin && sp.convidar === "1";
  // O convite do painel vem do id que existe na lista (nada do endereço entra na tela sem conferir).
  const pronto = convites.find((v) => v.status === "convite_aberto" && conviteDe(v)?.id === sp.convite);
  const dados = pronto && conviteDe(pronto);

  const painel = convidar ? (
    <Card id="convidar" className="h-fit space-y-4 p-5" aria-labelledby="convidar-titulo">
      <h2 id="convidar-titulo" className="text-lg font-semibold">Convidar visitante</h2>
      <ActionForm action={inviteVisitor} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" name="email" type="email" required maxLength={200} placeholder="pessoa@empresa.com" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="name">Nome na demo</Label>
          <Input id="name" name="name" required minLength={2} maxLength={60} placeholder="Só o primeiro nome" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="days">Dias de acesso (1 a 30)</Label>
          <Input id="days" name="days" type="number" min={1} max={30} defaultValue={14} required />
        </div>
        <p className="text-xs text-muted-foreground">
          O convite vale 7 dias. Os dias de acesso contam do primeiro acesso, e a pessoa cadastra um app autenticador ao entrar.
        </p>
        <Button type="submit" className="w-full">Convidar</Button>
      </ActionForm>
      <a href="/painel/visitantes?aba=convites" className="block text-sm font-medium text-primary-text underline underline-offset-4">Fechar</a>
    </Card>
  ) : pronto && dados ? (
    <Card id="convite" className="h-fit space-y-3 p-5" aria-labelledby="convite-titulo">
      <h2 id="convite-titulo" className="text-lg font-semibold">Convite pronto</h2>
      <p className="text-sm text-muted-foreground">O sistema não envia este convite. Copie e mande você.</p>
      <MensagemConvite nome={pronto.display_name} email={pronto.email} dias={dados.access_days} valeAte={conviteValeAte(dados.created_at)} />
      <a href="/painel/visitantes?aba=convites" className="block text-sm font-medium text-primary-text underline underline-offset-4">Fechar</a>
    </Card>
  ) : null;

  const comPainel = (conteudo: React.ReactNode, daAba: string) =>
    painel && daAba === aba ? (
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {conteudo}
        {painel}
      </div>
    ) : (
      conteudo
    );

  const tabelaAcesso =
    acesso.length === 0 ? (
      <EmptyState title="Ninguém com acesso agora" description="Quem você convida aparece aqui depois do primeiro acesso." />
    ) : (
      <Tabela titulo="Visitantes com acesso" colunas={["Pessoa", "Acesso até", "Último acesso"]}>
        {acesso.map((v) => (
          <tr key={v.email} className="border-b last:border-0">
            <Pessoa v={v} />
            <td className={td}>
              <span className="block font-medium tabular-nums">{v.access_expires_at && dia(v.access_expires_at)}</span>
              <span className="block text-xs text-muted-foreground">{v.access_expires_at && faltam(v.access_expires_at)}</span>
            </td>
            <td className={td}>{ultimoAcesso(v.last_access)}</td>
            <td className="py-2.5">
              <div className="flex flex-wrap justify-end gap-2">
                <Renovar v={v} rotulo="Renovar" />
                <ActionForm action={setVisitorAccess.bind(null, v.email)}>
                  <input type="hidden" name="end" value="on" />
                  <ConfirmSubmit
                    label={<>Encerrar<span className="sr-only"> {v.display_name}</span></>}
                    title={`Encerrar o acesso de ${v.display_name}?`}
                    consequence="O acesso acaba na hora: a próxima tela que a pessoa abrir já não mostra nada. Você pode liberar de novo na aba Encerrados. Fica na trilha de auditoria."
                    confirmLabel="Encerrar acesso"
                    variant="outline"
                    confirmVariant="destructive"
                    size="sm"
                  />
                </ActionForm>
              </div>
            </td>
          </tr>
        ))}
      </Tabela>
    );

  const tabelaConvites =
    convites.length === 0 ? (
      <EmptyState title="Nenhum convite aberto" description="Convide alguém para ver a plataforma, sem alterar nada." />
    ) : (
      <Tabela titulo="Convites que ninguém usou ainda" colunas={["Pessoa", "Convite vale até", "Acesso"]}>
        {convites.map((v) => {
          const c = conviteDe(v);
          const vencido = v.status === "convite_vencido";
          return (
            <tr key={v.email} className={"border-b last:border-0 " + (c && c.id === dados?.id ? "bg-accent/60" : "")}>
              <Pessoa v={v} />
              <td className={td}>
                <span className="whitespace-nowrap tabular-nums">{conviteValeAte(v.invited_at)}</span>
                {vencido && <Badge variant="outline" className="ml-2">vencido</Badge>}
              </td>
              <td className={td + " whitespace-nowrap"}>{c && `${c.access_days} ${c.access_days === 1 ? "dia" : "dias"}`}</td>
              <td className="py-2.5 text-right">
                {vencido ? (
                  <ActionForm action={inviteVisitor}>
                    <input type="hidden" name="email" value={v.email} />
                    <input type="hidden" name="name" value={v.display_name} />
                    <input type="hidden" name="days" value={c?.access_days ?? 14} />
                    <Button type="submit" variant="outline" size="sm">Convidar de novo<span className="sr-only"> {v.display_name}</span></Button>
                  </ActionForm>
                ) : (
                  <a href={`/painel/visitantes?aba=convites&convite=${c?.id}#convite`} className={buttonVariants({ variant: "outline", size: "sm" }) + " whitespace-nowrap"}>
                    Ver mensagem<span className="sr-only"> para {v.display_name}</span>
                  </a>
                )}
              </td>
            </tr>
          );
        })}
      </Tabela>
    );

  const tabelaEncerrados =
    encerrados.length === 0 ? (
      <EmptyState title="Nenhum acesso encerrado" description="O acesso vencido ou encerrado por você aparece aqui." />
    ) : (
      <Tabela titulo="Acessos encerrados" colunas={["Pessoa", "Encerrado em", "Último acesso"]}>
        {encerrados.map((v) => (
          <tr key={v.email} className="border-b last:border-0">
            <Pessoa v={v} />
            <td className={td + " tabular-nums"}>{v.access_expires_at && dia(v.access_expires_at)}</td>
            <td className={td}>{ultimoAcesso(v.last_access)}</td>
            <td className="py-2.5">
              <div className="flex justify-end"><Renovar v={v} rotulo="Liberar de novo" /></div>
            </td>
          </tr>
        ))}
      </Tabela>
    );

  return (
    <AppShell active="/painel/visitantes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Breadcrumbs items={[{ label: "Visitantes da demo" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Visitantes da demo</h1>
            <p className="mt-1 text-sm text-muted-foreground">Pessoas que podem ver a plataforma, sem alterar nada.</p>
          </div>
          {admin && (
            <a href="/painel/visitantes?aba=convites&convidar=1#convidar" className={buttonVariants()}>Convidar visitante</a>
          )}
        </div>

        <FlashMessage ok={sp.ok} />

        {!admin ? (
          <Card className="p-5 text-sm text-muted-foreground">Somente o administrador cuida dos visitantes.</Card>
        ) : (
          <Abas
            key={`${aba}-${sp.ok ?? ""}-${sp.convite ?? ""}`}
            label="Visitantes da demo"
            inicial={aba}
            abas={[
              { id: "acesso", label: "Com acesso", count: acesso.length },
              { id: "convites", label: "Convites abertos", count: convites.filter((v) => v.status === "convite_aberto").length },
              { id: "encerrados", label: "Encerrados", count: encerrados.length },
            ]}
            paineis={{
              acesso: comPainel(tabelaAcesso, "acesso"),
              convites: comPainel(tabelaConvites, "convites"),
              encerrados: comPainel(tabelaEncerrados, "encerrados"),
            }}
          />
        )}
      </div>
    </AppShell>
  );
}
