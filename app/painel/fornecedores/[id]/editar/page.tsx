import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { FlashMessage } from "@/components/vendors/flash";
import { VendorForm, type VendorValues } from "@/components/vendors/vendor-form";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "../../../LogoutButton";
import { updateVendor } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Editar fornecedor" };

export default async function EditarFornecedorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const { data } = await supabase.from("vendors").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const { data: areas } = await supabase.from("business_areas").select("id, name").order("name");

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <BackLink href={`/painel/fornecedores/${id}`} label="Voltar ao fornecedor" />
          <p className="text-sm text-muted-foreground">
            <Link href="/painel/fornecedores" className="hover:underline">Fornecedores</Link> ›{" "}
            <Link href={`/painel/fornecedores/${id}`} className="hover:underline">{data.name}</Link> › Editar
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Editar fornecedor</h1>
        </div>
        <FlashMessage erro={sp.erro} />
        <VendorForm action={updateVendor.bind(null, id)} values={data as VendorValues} submitLabel="Salvar alterações" areas={areas ?? []} />
      </div>
    </AppShell>
  );
}
