"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    if (error) {
      setBusy(false);
      // Generic message: do not reveal whether the e-mail exists.
      setError("E-mail ou senha inválidos. Confira e tente de novo.");
      return;
    }
    setPassword("");
    router.replace("/mfa");
    router.refresh();
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Entrar na equipe</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Acesse com seu e-mail e senha. Em seguida, confirme com o app autenticador.
      </p>

      <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate={false}>
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input
            id="email"
            type="email"
            required
            autoComplete="username"
            placeholder="voce@exemplo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "login-error" : undefined}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              className="pr-11"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "login-error" : undefined}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0 text-muted-foreground"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </Button>
          </div>
        </div>

        <div aria-live="assertive">
          {error && (
            <Alert variant="destructive" id="login-error" role="alert">
              <AlertCircle aria-hidden="true" />
              <span>{error}</span>
            </Alert>
          )}
        </div>

        <Button type="submit" className="w-full" size="lg" disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="animate-spin" aria-hidden="true" /> Entrando...
            </>
          ) : (
            "Entrar"
          )}
        </Button>
        {/* UX-15c (item 29): ajuda no acesso na própria tela, como na página 47 do desenho. */}
        <div className="flex flex-wrap justify-between gap-3 text-sm">
          <a href="/login/esqueci" className="font-medium text-primary-text underline underline-offset-4">
            Esqueci a senha
          </a>
          <a href="/fornecedor/entrar" className="font-medium text-primary-text underline underline-offset-4">
            Sou fornecedor
          </a>
        </div>
      </form>

      <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <LockKeyhole className="size-3.5" aria-hidden="true" />
        Conexão protegida · Acesso só para usuários cadastrados
      </p>
      <p className="mt-3 text-center text-sm">
        <a href="/visitante/entrar" className="text-primary hover:underline">
          Recebeu convite para a demo? Entrar com código
        </a>
      </p>
    </div>
  );
}
