"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { PortasDeEntrada, type Porta } from "@/components/auth/portas";

/**
 * Sign-in with a one-time code sent by e-mail (no password). Used by vendor contacts
 * and by invited demo visitors. Who may get an account is decided by the database
 * (Auth Hook, migrations 014 and 027), never by this form.
 */
export function VendorLoginForm({
  title = "Portal do fornecedor",
  intro = "Informe o e-mail cadastrado pela empresa contratante. Enviaremos um código de acesso.",
  placeholder = "voce@fornecedor.com",
  redirectTo = "/fornecedor",
  porta = "fornecedor",
}: { title?: string; intro?: string; placeholder?: string; redirectTo?: string; porta?: Porta } = {}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    // shouldCreateUser: the first login creates the auth user. The database hook
    // (migration 014) only lets active vendor contacts be created; others get 403.
    const { error } = await createClient().auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: true } });
    setBusy(false);
    // 403 = e-mail not registered. Show the same neutral screen as a success.
    if (error && error.status !== 403) {
      setError("Não foi possível enviar o código agora. Aguarde um minuto e tente de novo.");
      return;
    }
    setStep("code");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    if (error) {
      setBusy(false);
      setError("Código inválido ou vencido. Confira ou peça um novo.");
      return;
    }
    setCode("");
    router.replace(redirectTo);
    router.refresh();
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {step === "email"
          ? intro
          : `Se ${email} estiver cadastrado, você recebeu um código. Ele vale por poucos minutos.`}
      </p>

      {/* UX-15d (página 46): as três portas, com a atual marcada. Só no passo do e-mail. */}
      {step === "email" && (
        <div className="mt-6">
          <PortasDeEntrada atual={porta} />
        </div>
      )}

      {step === "email" ? (
        <form onSubmit={sendCode} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" required autoComplete="email" placeholder={placeholder} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && (
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden="true" />
              <span>{error}</span>
            </Alert>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Mail aria-hidden="true" />} Enviar código
          </Button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-8 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="code">Código</Label>
            <Input id="code" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" maxLength={10} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          {error && (
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden="true" />
              <span>{error}</span>
            </Alert>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Entrar
          </Button>
          <button type="button" className="w-full text-sm text-primary hover:underline" onClick={() => setStep("email")}>
            Usar outro e-mail ou pedir novo código
          </button>
        </form>
      )}
    </div>
  );
}
