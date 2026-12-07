import type { Metadata } from "next";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { AppShell } from "@/components/app/app-shell";
import { FlashMessage } from "@/components/vendors/flash";
import { VendorForm } from "@/components/vendors/vendor-form";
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
  const { data: areas } = await supabase.from("business_areas").select("id, name").order("name");
  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <BackLink href="/painel/fornecedores" label="Voltar para fornecedores" />
          <Breadcrumbs items={[{ label: "Fornecedores", href: "/painel/fornecedores" }, { label: "Novo fornecedor" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Novo fornecedor</h1>
          <p className="mt-1 text-sm text-muted-foreground">Use apenas dados fictícios.</p>
        </div>
        <FlashMessage erro={sp.erro} />
        <VendorForm action={createVendor} submitLabel="Cadastrar fornecedor" showDemo areas={areas ?? []} />
      </div>
    </AppShell>
  );
}
