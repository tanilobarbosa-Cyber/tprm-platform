import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { RopaWizard } from "@/components/privacy/ropa-wizard";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FlashMessage } from "@/components/vendors/flash";
import { canEditRopa } from "@/lib/privacy/ropa";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../../LogoutButton";
import { createActivity } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Nova operação" };

export default async function NovaOperacaoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const editor = canEditRopa(role);
  const [{ data: areas }, { data: vendors }] = await Promise.all([
    supabase.from("business_areas").select("id, name").order("name"),
    editor ? // Só quem já tem o papel no tratamento classificado: o banco recusa ligar os outros (mesmo filtro da ficha).
      supabase.from("vendors").select("id, name").not("privacy_role", "is", null).order("name").limit(500) : Promise.resolve({ data: [] }),
  ]);

  return (
    <AppShell active="/painel/privacidade/ropa" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Operações (ROPA)", href: "/painel/privacidade/ropa" }, { label: "Nova" }]} />
          <h1 className="text-2xl font-semibold tracking-tight">Nova operação</h1>
          <p className="mt-1 text-sm text-muted-foreground">Quatro etapas. O código ROPA-NNN é gerado pelo banco. Use só dados fictícios.</p>
        </div>
        <FlashMessage ok={sp.ok} />
        {editor ? (
          <RopaWizard action={createActivity} areas={areas ?? []} vendors={vendors ?? []} />
        ) : (
          <Card className="space-y-3 p-5 text-sm">
            {/* Teste de tela da UX-17g3 (Administrador): o aviso não dizia o que fazer. */}
            <p>
              Seu papel ({role ? ROLE_LABEL[role] : "sem papel"}) lê o inventário, mas não registra operações. Quem registra é o Analista de risco ou o
              Encarregado (DPO).
            </p>
            <Link href="/painel/privacidade/ropa" className={buttonVariants({ variant: "outline", size: "sm" })}>Voltar para Operações (ROPA)</Link>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
