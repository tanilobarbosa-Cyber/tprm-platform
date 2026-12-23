"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";

/**
 * "Esqueci a senha" (UX-15c, item 29; página 47 do desenho).
 * 1) E-mail: o Supabase manda um código (modelo "Reset password", supabase/templates/recuperar_senha.html).
 *    A tela mostra sempre a mesma resposta, exista o e-mail ou não.
 * 2) Código do e-mail: abre uma sessão de recuperação (só primeiro fator).
 * 3) Código do app autenticador + senha nova: o Supabase só troca a senha de quem tem MFA depois do
 *    segundo fator (AAL2), então quem tem só o e-mail não troca a senha. No fim, as outras sessões
 *    são encerradas, como no mercado depois de uma troca de senha.
 */
type Passo = "email" | "codigo" | "nova";
type Fator = { id: string; reserva: boolean };

export function EsqueciSenha() {
  const router = useRouter();
  const [passo, setPasso] = useState<Passo>("email");
  const [email, setEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [fatores, setFatores] = useState<Fator[]>([]);
  const [fator, setFator] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErro(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim().toLowerCase());
    setBusy(false);
    // Só limite de envio aparece; "e-mail não existe" nunca (mesma tela para todos).
    if (error && error.status === 429) {
      setErro("Muitos pedidos seguidos. Aguarde um minuto e tente de novo.");
      return;
    }
    setPasso("codigo");
  }

  async function confirmarCodigo(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErro(null);
    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: codigo.trim(), type: "recovery" });
    if (error) {
      setBusy(false);
      setErro("Código inválido ou vencido. Confira ou peça um novo.");
      return;
    }
    const { data } = await supabase.auth.mfa.listFactors();
    const lista = (data?.totp ?? [])
      .map((f) => ({ id: f.id, reserva: (f.friendly_name ?? "").startsWith("reserva-") }))
      .sort((a, b) => Number(a.reserva) - Number(b.reserva));
    setFatores(lista);
    setFator(lista[0]?.id ?? null);
    setCodigo("");
    setBusy(false);
    setPasso("nova");
  }

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const app = String(fd.get("codigo_app") ?? "").trim();
    const nova = String(fd.get("senha_nova") ?? "");
    const repetida = String(fd.get("senha_repetida") ?? "");
    if (nova.length < 8) return setErro("A senha nova precisa de pelo menos 8 caracteres.");
    if (nova !== repetida) return setErro("As duas senhas novas estão diferentes.");
    setBusy(true);
    setErro(null);
    const supabase = createClient();
    if (fator) {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fator, code: app });
      if (error) {
        setBusy(false);
        setErro("Código do app inválido ou vencido. Aguarde o próximo código e tente de novo.");
        return;
      }
    }
    const { error } = await supabase.auth.updateUser({ password: nova });
    if (error) {
      setBusy(false);
      setErro(
        error.code === "same_password"
          ? "A senha nova precisa ser diferente da atual."
          : error.code === "weak_password"
            ? "Senha fraca: use pelo menos 8 caracteres, de preferência uma frase."
            : "Não foi possível trocar a senha. Peça um código novo e tente de novo.",
      );
      return;
    }
    await supabase.auth.signOut({ scope: "others" });
    // /mfa leva ao painel quem já confirmou o app, e guia o cadastro de quem ainda não tem.
    router.replace("/mfa");
    router.refresh();
  }

  const reservaAtivo = fatores.find((f) => f.id === fator)?.reserva;

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Esqueci a senha</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {passo === "email" && "Informe o e-mail da equipe. Enviaremos um código para criar uma senha nova."}
        {passo === "codigo" && `Se ${email} estiver cadastrado, o código chegou agora. Ele vale por pouco tempo.`}
        {passo === "nova" &&
          (fator
            ? "Para sua segurança, confirme com o app autenticador e crie a senha nova."
            : "Crie a senha nova. No próximo passo, você cadastra o app autenticador.")}
      </p>

      {passo === "email" && (
        <form onSubmit={enviar} className="mt-8 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Erro texto={erro} />
          <Button type="submit" className="w-full" size="lg" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Mail aria-hidden="true" />} Enviar código
          </Button>
        </form>
      )}

      {passo === "codigo" && (
        <form onSubmit={confirmarCodigo} className="mt-8 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="codigo">Código do e-mail</Label>
            <Input id="codigo" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" maxLength={10} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
          </div>
          <Erro texto={erro} />
          <Button type="submit" className="w-full" size="lg" disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Continuar
          </Button>
          <button type="button" className="w-full text-sm font-medium text-primary-text underline underline-offset-4" onClick={() => { setPasso("email"); setErro(null); }}>
            Usar outro e-mail ou pedir novo código
          </button>
        </form>
      )}

      {passo === "nova" && (
        <form onSubmit={salvar} className="mt-8 space-y-5">
          {fator && (
            <div className="space-y-2">
              <Label htmlFor="codigo_app">{reservaAtivo ? "Código do app autenticador reserva" : "Código do app autenticador"}</Label>
              <Input id="codigo_app" name="codigo_app" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6} />
              {fatores.length > 1 && (
                <button
                  type="button"
                  className="text-sm font-medium text-primary-text underline underline-offset-4"
                  onClick={() => setFator(fatores.find((f) => f.id !== fator)?.id ?? fator)}
                >
                  {reservaAtivo ? "Usar o app principal" : "Perdeu o celular? Usar o app reserva"}
                </button>
              )}
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="senha_nova">Senha nova</Label>
            <Input id="senha_nova" name="senha_nova" type="password" required minLength={8} autoComplete="new-password" aria-describedby="senha-dica" />
            <p id="senha-dica" className="text-xs text-muted-foreground">Pelo menos 8 caracteres. Uma frase longa é mais segura.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="senha_repetida">Repita a senha nova</Label>
            <Input id="senha_repetida" name="senha_repetida" type="password" required minLength={8} autoComplete="new-password" />
          </div>
          <Erro texto={erro} />
          <Button type="submit" className="w-full" size="lg" disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Salvar a senha nova
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm">
        <a href="/login" className="font-medium text-primary-text underline underline-offset-4">
          Voltar para Entrar
        </a>
      </p>
    </div>
  );
}

function Erro({ texto }: { texto: string | null }) {
  return (
    <div aria-live="assertive">
      {texto && (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{texto}</span>
        </Alert>
      )}
    </div>
  );
}
