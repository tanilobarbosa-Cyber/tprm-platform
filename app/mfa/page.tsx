"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthShell } from "@/components/auth/auth-shell";
import { MfaView, type MfaMode } from "@/components/auth/mfa-view";

function toImgSrc(qr: string) {
  return qr.startsWith("data:") ? qr : `data:image/svg+xml;utf-8,${encodeURIComponent(qr)}`;
}

export default function MfaPage() {
  const router = useRouter();
  const [mode, setMode] = useState<MfaMode>("loading");
  const [factorId, setFactorId] = useState("");
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // UX-15: app principal e app reserva (os dois são TOTP verificados; o reserva tem nome "reserva-...").
  const [verified, setVerified] = useState<{ id: string; reserva: boolean }[]>([]);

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
      const list = factors.totp
        .map((f) => ({ id: f.id, reserva: (f.friendly_name ?? "").startsWith("reserva-") }))
        .sort((a, b) => Number(a.reserva) - Number(b.reserva));
      if (list.length > 0) {
        setVerified(list);
        setFactorId(list[0].id);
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

  async function verify(code: string) {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId, code });
    if (error) {
      setBusy(false);
      setError("Código inválido ou expirado. Aguarde o próximo código do app e tente de novo.");
      return;
    }
    setSecret("");
    setQr("");
    router.replace("/painel");
    router.refresh();
  }

  return (
    <AuthShell>
      <MfaView
        mode={mode}
        qr={qr}
        secret={secret}
        busy={busy}
        error={error}
        onSubmit={verify}
        switchLabel={
          verified.length > 1
            ? verified.find((f) => f.id === factorId)?.reserva
              ? "Usar o app principal"
              : "Perdeu o celular? Usar o app reserva"
            : undefined
        }
        podeUsarReserva={verified.length > 1 && !verified.find((f) => f.id === factorId)?.reserva}
        onHelp={async () => {
          // UX-15c: só avisa os administradores (migração 085); nenhum acesso muda aqui.
          const { error } = await createClient().rpc("request_access_help");
          return !error;
        }}
        onSwitch={() => {
          const next = verified.find((f) => f.id !== factorId);
          if (next) {
            setFactorId(next.id);
            setError(null);
          }
        }}
      />
    </AuthShell>
  );
}
