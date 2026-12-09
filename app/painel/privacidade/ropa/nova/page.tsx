import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { RopaForm } from "@/components/privacy/ropa-form";
import { Card } from "@/components/ui/card";
import { FlashMessage } from "@/components/vendors/flash";
import { canEditRopa } from "@/lib/privacy/ropa";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../../LogoutButton";
import { createActivity } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nova operação de tratamento" };

export default async function NovaOperacaoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const { data: areas } = await supabase.from("business_areas").select("id, name").order("name");

  return (
    <AppShell active="/painel/privacidade/ropa" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Inventário (ROPA)", href: "/painel/privacidade/ropa" }, { label: "Nova operação" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Nova operação de tratamento</h1>
          <p className="mt-1 text-sm text-muted-foreground">O código ROPA-NNN é gerado pelo banco. Use só dados fictícios.</p>
        </div>
        <FlashMessage erro={sp.erro} ok={sp.ok} />
        {canEditRopa(role) ? (
          <Card className="p-5">
            <RopaForm action={createActivity} areas={areas ?? []} submitLabel="Registrar operação" />
          </Card>
        ) : (
          <Card className="p-5 text-sm">Somente analista ou Encarregado registra operações no inventário.</Card>
        )}
      </div>
    </AppShell>
  );
}
