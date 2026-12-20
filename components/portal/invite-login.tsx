import { redirect } from "next/navigation";
import { Lock, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/brand";
import { Card } from "@/components/ui/card";
import { VendorLoginForm } from "@/components/auth/vendor-login-form";
import { createClient } from "@/lib/supabase/server";

/**
 * Tela do convite (migração 055, fatia S1). O link do e-mail não dá acesso a nada:
 * só diz para onde o login leva. Responder exige o código no e-mail do contato, e o
 * banco confere o contato pelo auth.uid() em cada gravação (trilha com a pessoa).
 */
export async function InviteLogin({
  valid,
  title,
  vendor,
  detail,
  emailHint,
  contactHasPortal = true,
  redirectTo,
}: {
  valid: boolean;
  title: string;
  vendor?: string;
  detail?: string;
  emailHint?: string | null;
  contactHasPortal?: boolean;
  redirectTo: string;
}) {
  // Já entrou no portal: segue direto. A página de destino confere se o contato é do fornecedor.
  if (valid) {
    const { data } = await (await createClient()).auth.getClaims();
    if (data?.claims?.sub) redirect(redirectTo);
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-between px-4">
          <Brand className="text-sm" />
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-4" aria-hidden="true" /> Portal do fornecedor
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 py-10">
        {!valid ? (
          <Card className="p-8 text-center">
            <h1 className="text-xl font-semibold">Link inválido ou expirado</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Este link não existe, venceu ou foi substituído por um mais novo. Peça um novo convite a quem enviou, ou entre direto em{" "}
              <a href="/fornecedor/entrar" className="text-primary underline">Portal do fornecedor</a>.
            </p>
          </Card>
        ) : (
          <>
            <Card className="space-y-5 p-6">
              {vendor && (
                <span className="inline-flex rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
                  {vendor}
                  {detail ? ` · ${detail}` : ""}
                </span>
              )}
              <VendorLoginForm
                title={title}
                intro={
                  emailHint
                    ? `Para entrar, use o e-mail que recebeu o convite (${emailHint}). Enviaremos um código de acesso.`
                    : "Informe o e-mail que recebeu o convite. Enviaremos um código de acesso."
                }
                redirectTo={redirectTo}
              />
              {!contactHasPortal && (
                <p className="rounded-md border border-warning/60 p-3 text-sm">
                  Este e-mail ainda não tem acesso ao portal. Peça à empresa que o cadastre como contato do portal e tente de novo.
                </p>
              )}
            </Card>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              <li className="flex gap-2">
                <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> O convite é pessoal: só o e-mail cadastrado consegue entrar.
              </li>
              <li className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> Cada resposta fica registrada com o seu nome e a hora.
              </li>
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
