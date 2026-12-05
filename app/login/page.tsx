"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      // Generic message: do not reveal whether the e-mail exists.
      setError("E-mail ou senha inválidos.");
      return;
    }
    setPassword("");
    router.replace("/mfa");
    router.refresh();
  }

  return (
    <main style={box}>
      <h1>Entrar</h1>
      <form onSubmit={onSubmit} style={{ display: "grid", gap: 12 }}>
        <label>
          E-mail
          <input type="email" required autoComplete="username" value={email}
            onChange={(e) => setEmail(e.target.value)} style={input} />
        </label>
        <label>
          Senha
          <input type="password" required autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} style={input} />
        </label>
        <button type="submit" disabled={busy}>{busy ? "Entrando..." : "Entrar"}</button>
        {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
      </form>
      <p><small>Após a senha, o segundo fator (app autenticador) é obrigatório.</small></p>
    </main>
  );
}

const box: React.CSSProperties = { maxWidth: 360, margin: "4rem auto", padding: "0 1rem" };
const input: React.CSSProperties = { display: "block", width: "100%", padding: 8, marginTop: 4 };
