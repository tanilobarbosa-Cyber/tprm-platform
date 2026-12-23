import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { EsqueciSenha } from "@/components/auth/esqueci-senha";

export const metadata: Metadata = { title: "Esqueci a senha" };

export default function EsqueciPage() {
  return (
    <AuthShell>
      <EsqueciSenha />
    </AuthShell>
  );
}
