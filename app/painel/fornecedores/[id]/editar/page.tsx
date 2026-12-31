import { VENDOR_COLUMNS } from "@/lib/vendors/columns";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { FlashMessage } from "@/components/vendors/flash";
import type { VendorValues } from "@/components/vendors/vendor-form";
import { VendorEditor } from "@/components/vendors/vendor-editor";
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
  // Mínimo privilégio na tela: só a equipe de TPRM edita (o banco já recusa os demais).
  if (role !== "admin" && role !== "analyst") redirect(`/painel/fornecedores/${id}?aviso=so-equipe`);
  const { data: row } = await supabase.from("vendors").select(VENDOR_COLUMNS as "*").eq("id", id).maybeSingle();
  if (!row) notFound();
  // E-mail de contato do cadastro (039): fora da leitura direta; só a função devolve, a quem pode.
  const { data: contactEmail } = await supabase.rpc("vendor_contact_email", { p_vendor: id });
  const data = { ...row, contact_email: (contactEmail as string | null) ?? null };
  const [{ data: areas }, { data: existentes }] = await Promise.all([
    supabase.from("business_areas").select("id, name").order("name"),
    // Para o aviso de CNPJ repetido, no escopo da RLS.
    supabase.from("vendors").select("id, name, synthetic_tax_id").not("synthetic_tax_id", "is", null).neq("id", id).limit(2000),
  ]);

  return (
    <AppShell active="/painel/fornecedores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href={`/painel/fornecedores/${id}`} label="Voltar ao fornecedor" />
          <Breadcrumbs items={[{ label: "Fornecedores", href: "/painel/fornecedores" }, { label: data.name, href: `/painel/fornecedores/${id}` }, { label: "Editar" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Editar {data.name}</h1>
          <p className="text-sm text-muted-foreground">Cadastro em três partes. O que muda na classificação aparece ao lado antes de salvar.</p>
        </div>
        <FlashMessage />
        {/* UX-17d (página 14): abas e "O que vai mudar"; o motivo da mudança de tier fica na trilha (090). */}
        <VendorEditor action={updateVendor.bind(null, id)} values={data as VendorValues} areas={areas ?? []} existentes={existentes ?? []} vendorId={id} />
      </div>
    </AppShell>
  );
}
