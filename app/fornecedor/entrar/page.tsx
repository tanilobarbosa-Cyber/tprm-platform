import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { VendorLoginForm } from "@/components/auth/vendor-login-form";

export const metadata: Metadata = { title: "Portal do fornecedor", robots: { index: false, follow: false } };

export default function VendorLoginPage() {
  return (
    <AuthShell>
      <VendorLoginForm />
    </AuthShell>
  );
}
