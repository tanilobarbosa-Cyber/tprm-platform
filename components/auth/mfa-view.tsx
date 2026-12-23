"use client";

import { useState } from "react";
import { AlertCircle, Check, Copy, KeyRound, Loader2, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

export type MfaMode = "loading" | "enroll" | "verify";

export interface MfaViewProps {
  mode: MfaMode;
  qr?: string;
  secret?: string;
  busy: boolean;
  error: string | null;
  onSubmit: (code: string) => void;
  /** UX-15: com app reserva cadastrado, troca o app usado na verificação (ex.: "Usar o app reserva"). */
  switchLabel?: string;
  onSwitch?: () => void;
  /** UX-15c (item 29): "Perdi o acesso ao app" pede ajuda ao administrador. Resolve true se o pedido saiu. */
  onHelp?: () => Promise<boolean>;
  /** Há app reserva e a verificação ainda está no principal: o painel de ajuda oferece usar o reserva. */
  podeUsarReserva?: boolean;
}

export function MfaView({ mode, qr, secret, busy, error, onSubmit, switchLabel, onSwitch, onHelp, podeUsarReserva }: MfaViewProps) {
  const [code, setCode] = useState("");
  const [ajuda, setAjuda] = useState<"fechada" | "aberta" | "enviando" | "pedida" | "erro">("fechada");
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState(false);

  function submit(value: string) {
    if (value.length !== 6 || busy) return;
    onSubmit(value);
    setCode("");
  }

  const title = mode === "enroll" ? "Configure o segundo fator" : "Confirme sua identidade";
  const subtitle =
    mode === "enroll"
      ? "Primeiro acesso: vincule um app autenticador (Google Authenticator, Microsoft Authenticator, 1Password ou similar)."
      : "Digite o código de 6 dígitos que aparece no seu app autenticador.";

  return (
    <div>
      <span className="mb-4 flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <ShieldCheck className="size-6" aria-hidden="true" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>

      {mode === "loading" && !error && (
        <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Carregando...
        </p>
      )}

      {mode === "enroll" && (
        <ol className="mt-8 space-y-6">
          <li>
            <p className="flex items-center gap-2 text-sm font-medium">
              <StepNumber n={1} /> <Smartphone className="size-4" aria-hidden="true" /> Escaneie o QR code
            </p>
            <div className="mt-3 flex justify-center rounded-lg border bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR code para cadastrar o app autenticador" width={176} height={176} />
            </div>
            <div className="mt-2">
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto px-0"
                onClick={() => setShowSecret((s) => !s)}
                aria-expanded={showSecret}
                aria-controls="mfa-secret"
              >
                <KeyRound aria-hidden="true" />
                {showSecret ? "Ocultar chave manual" : "Não consigo escanear"}
              </Button>
              {showSecret && (
                <div id="mfa-secret" className="mt-2 flex items-center gap-2 rounded-md border bg-muted p-2">
                  <code className="flex-1 break-all font-mono text-xs">{secret}</code>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(secret ?? "");
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    aria-label="Copiar chave"
                  >
                    {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  </Button>
                </div>
              )}
            </div>
          </li>
          <li>
            <p className="flex items-center gap-2 text-sm font-medium">
              <StepNumber n={2} /> Digite o código gerado pelo app
            </p>
          </li>
        </ol>
      )}

      {(mode === "enroll" || mode === "verify") && (
        <form
          className="mt-4 space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            submit(code);
          }}
        >
          <div className="flex justify-center sm:justify-start">
            <InputOTP
              maxLength={6}
              value={code}
              onChange={setCode}
              onComplete={submit}
              inputMode="numeric"
              pattern="^[0-9]+$"
              autoComplete="one-time-code"
              autoFocus
              disabled={busy}
              aria-label="Código de 6 dígitos"
              aria-describedby={error ? "mfa-error" : undefined}
            >
              <InputOTPGroup>
                {[0, 1, 2].map((i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
              <span className="text-muted-foreground" aria-hidden="true">–</span>
              <InputOTPGroup>
                {[3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={busy || code.length !== 6}>
            {busy ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" /> Verificando...
              </>
            ) : (
              "Verificar"
            )}
          </Button>
          {mode === "verify" && switchLabel && onSwitch && (
            <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={onSwitch} disabled={busy}>
              {switchLabel}
            </Button>
          )}
        </form>
      )}

      {mode === "verify" && onHelp && (
        <div className="mt-4 border-t pt-4">
          {ajuda === "fechada" ? (
            <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => setAjuda("aberta")} aria-expanded={false}>
              Perdi o acesso ao app
            </Button>
          ) : (
            <section id="mfa-ajuda" aria-labelledby="mfa-ajuda-titulo" className="space-y-3 text-sm">
              <h2 id="mfa-ajuda-titulo" className="font-semibold">Perdeu o app autenticador?</h2>
              {podeUsarReserva && onSwitch && (
                <p>
                  Você tem um app reserva.{" "}
                  <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => { onSwitch(); setAjuda("fechada"); }}>
                    Usar o app reserva
                  </Button>
                </p>
              )}
              <p className="font-medium">{podeUsarReserva ? "Perdeu os dois?" : "Não tem app reserva?"}</p>
              <p className="text-muted-foreground">
                Peça ajuda ao administrador. Ele confere quem é você por outro canal antes de liberar um app novo. Ninguém da
                equipe pede a sua senha ou o seu código.
              </p>
              {ajuda === "pedida" ? (
                <Alert variant="success" role="status">
                  <Check aria-hidden="true" />
                  <span>Pedido enviado ao administrador. Quando ele liberar, entre de novo e cadastre o app novo.</span>
                </Alert>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={ajuda === "enviando"}
                  onClick={async () => {
                    setAjuda("enviando");
                    setAjuda((await onHelp()) ? "pedida" : "erro");
                  }}
                >
                  {ajuda === "enviando" && <Loader2 className="animate-spin" aria-hidden="true" />} Pedir ajuda
                </Button>
              )}
              {ajuda === "erro" && (
                <Alert variant="destructive" role="alert">
                  <AlertCircle aria-hidden="true" />
                  <span>Não foi possível enviar agora. Tente de novo em um minuto.</span>
                </Alert>
              )}
            </section>
          )}
        </div>
      )}

      <div aria-live="assertive" className="mt-4">
        {error && (
          <Alert variant="destructive" id="mfa-error" role="alert">
            <AlertCircle aria-hidden="true" />
            <span>{error}</span>
          </Alert>
        )}
      </div>
    </div>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
      {n}
    </span>
  );
}
