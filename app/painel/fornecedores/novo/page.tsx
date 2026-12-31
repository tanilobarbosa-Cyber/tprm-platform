import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { AppShell } from "@/components/app/app-shell";
import { FlashMessage } from "@/components/vendors/flash";
import { VendorWizard } from "@/components/vendors/vendor-wizard";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "../../LogoutButton";
import { createVendor } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Novo fornecedor" };

export default async function NovoFornecedorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  // Mínimo privilégio na tela: só a equipe de TPRM cadastra (o banco já recusa os demais).
  if (role !== "admin" && role !== "analyst") redirect("/painel/fornecedores?aviso=so-equipe");
  const [{ data: areas }, { data: existentes }, { data: membros }] = await Promise.all([
    supabase.from("business_areas").select("id, name, manager_id").order("name"),
    // Para os avisos de nome parecido e de CNPJ repetido, no escopo da RLS.
    supabase.from("vendors").select("id, name, synthetic_tax_id").order("name").limit(2000),
    supabase.rpc("list_members"),
  ]);
  const donos = ((membros ?? []) as { user_id: string; display_name: string; role: string; is_active: boolean }[])
    .filter((m) => m.role === "risk_owner" && m.is_active)
    .map((m) => ({ id: m.user_id, name: m.display_name }));
  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href="/painel/fornecedores" label="Voltar para fornecedores" />
          <Breadcrumbs items={[{ label: "Fornecedores", href: "/painel/fornecedores" }, { label: "Novo fornecedor" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Novo fornecedor</h1>
          <p className="mt-1 text-sm text-muted-foreground">Quatro etapas curtas. Use apenas dados fictícios.</p>
        </div>
        <FlashMessage />
        <VendorWizard action={createVendor} showDemo areas={areas ?? []} donos={donos} existentes={existentes ?? []} />
      </div>
    </AppShell>
  );
}
