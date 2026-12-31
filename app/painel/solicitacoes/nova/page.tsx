import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { AppShell } from "@/components/app/app-shell";
import { FlashMessage } from "@/components/vendors/flash";
import { NovaSolicitacao } from "@/components/solicitacoes/nova-solicitacao";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { isReadOnlyRole } from "@/lib/rbac";
import { LogoutButton } from "../../LogoutButton";
import { createRequest, nomeJaExiste } from "../actions";
import { hojeISO } from "@/lib/datas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nova solicitação" };

/** Nova solicitação (UX-17b, página 12 do desenho). Quem é só leitura volta para a lista. */
export default async function NovaSolicitacaoPage() {
  const { supabase, userId, name, role } = await requireStaff();
  if (isReadOnlyRole(role)) redirect("/painel/solicitacoes");
  const [{ data: areas }, { data: membros }] = await Promise.all([
    supabase.from("business_areas").select("id, name, manager_id").order("name"),
    supabase.rpc("list_members"),
  ]);
  const eu = ((membros ?? []) as { user_id: string; role: string; area_id: string | null }[]).find((m) => m.user_id === userId);
  return (
    <AppShell active="/painel/solicitacoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href="/painel/solicitacoes" label="Voltar para solicitações" />
          <Breadcrumbs items={[{ label: "Solicitações", href: "/painel/solicitacoes" }, { label: "Nova" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Nova solicitação</h1>
          <p className="mt-1 text-sm text-muted-foreground">Conte o que você precisa. A análise de risco é com a gente. Use apenas dados fictícios.</p>
        </div>
        <FlashMessage />
        <NovaSolicitacao action={createRequest} nomeJaExiste={nomeJaExiste} hoje={hojeISO()} areas={areas ?? []} minhaArea={eu?.area_id ?? null} souDono={eu?.role === "risk_owner"} />
      </div>
    </AppShell>
  );
}
