import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { VendorLoginForm } from "@/components/auth/vendor-login-form";
import { destinoDoPortal } from "@/lib/portal/inicio";

export const metadata: Metadata = { title: "Portal do fornecedor", robots: { index: false, follow: false } };

/** ?ir= traz de volta à tela do aviso depois do código (109). Só aceita correção ou questionário do próprio portal. */
export default async function VendorLoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ir } = await searchParams;
  return (
    <AuthShell>
      <VendorLoginForm redirectTo={destinoDoPortal(ir)} />
    </AuthShell>
  );
}
