"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Mode = "loading" | "enroll" | "verify";

function toImgSrc(qr: string) {
  return qr.startsWith("data:") ? qr : `data:image/svg+xml;utf-8,${encodeURIComponent(qr)}`;
}

export default function MfaPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("loading");
  const [factorId, setFactorId] = useState<string>("");
  const [qr, setQr] = useState<string>("");
  const [secret, setSecret] = useState<string>("");
  const [showSecret, setShowSecret] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel === "aal2") {
        router.replace("/painel");
        return;
      }
      const { data: factors, error } = await supabase.auth.mfa.listFactors();
      if (error) {
        setError("Não foi possível carregar o MFA. Entre novamente.");
        return;
      }
      const verified = factors.totp[0];
      if (verified) {
        setFactorId(verified.id);
        setMode("verify");
        return;
      }
      // Remove abandoned, never-verified factors before enrolling a new one.
      for (const f of factors.all) {
        if (f.factor_type === "totp" && f.status === "unverified") {
          await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
      }
      const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `tprm-${Date.now()}`,
      });
      if (enrollError || !enrolled) {
        setError("Não foi possível iniciar o cadastro do MFA.");
        return;
      }
      setFactorId(enrolled.id);
      setQr(toImgSrc(enrolled.totp.qr_code));
      setSecret(enrolled.totp.secret);
      setMode("enroll");
    })();
  }, [router]);

  async function onVerify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
    setBusy(false);
    setCode("");
    if (error) {
      setError("Código inválido ou expirado. Tente o próximo código do app.");
      return;
    }
    setSecret("");
    setQr("");
    router.replace("/painel");
    router.refresh();
  }

  return (
    <main style={{ maxWidth: 380, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Segundo fator</h1>
      {mode === "loading" && !error && <p>Carregando...</p>}

      {mode === "enroll" && (
        <>
          <p>1. Abra seu app autenticador e escaneie o QR code abaixo.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR code do MFA" width={200} height={200} />
          <p>
            <button type="button" onClick={() => setShowSecret((s) => !s)}>
              {showSecret ? "Ocultar chave" : "Não consigo escanear"}
            </button>
          </p>
          {showSecret && <code style={{ wordBreak: "break-all" }}>{secret}</code>}
          <p>2. Digite o código de 6 dígitos que aparece no app.</p>
        </>
      )}

      {mode === "verify" && <p>Digite o código de 6 dígitos do seu app autenticador.</p>}

      {(mode === "enroll" || mode === "verify") && (
        <form onSubmit={onVerify} style={{ display: "grid", gap: 12 }}>
          <input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required
            autoComplete="one-time-code" value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            style={{ padding: 8, fontSize: 20, letterSpacing: 4 }} />
          <button type="submit" disabled={busy || code.length !== 6}>
            {busy ? "Verificando..." : "Verificar"}
          </button>
        </form>
      )}
      {error && <p role="alert" style={{ color: "crimson" }}>{error}</p>}
    </main>
  );
}
