import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { VendorLoginForm } from "@/components/auth/vendor-login-form";

export const metadata: Metadata = { title: "Entrar na demo", robots: { index: false, follow: false } };

// Invited visitors only: the account is created on the first code only if an admin
// invited the e-mail (invite_visitor, migration 027). MFA is set up right after.
export default function VisitorLoginPage() {
  return (
    <AuthShell>
      <VendorLoginForm
        title="Entrar na demo"
        intro="Acesso só por convite pessoal de Tanilo Barbosa. Use o e-mail convidado: você recebe por e-mail apenas um código de acesso e, no primeiro acesso, configura o MFA."
        placeholder="voce@empresa.com"
        redirectTo="/mfa"
        porta="visitante"
      />
    </AuthShell>
  );
}
