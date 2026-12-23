"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Minha conta > Segurança (UX-15, item 36, página 39 do desenho).
 *
 * Regras de mercado seguidas (conferência em docs/propostas/ux-telas-centerline.md):
 * - Trocar a senha pede a senha atual (OWASP ASVS V2.1.6). O servidor só obriga quando o
 *   "Require current password" está ligado no Supabase Auth; aqui a tela sempre pede.
 * - Trocar ou acrescentar app autenticador pede antes um código do app que já vale
 *   (NIST SP 800-63B-4: autenticar antes de vincular outro autenticador).
 * - O app antigo só sai depois que o novo foi verificado: ninguém fica sem MFA no meio.
 * - "Sair dos outros aparelhos" encerra as outras sessões e mantém esta.
 *
 * Os fatores TOTP: o principal se chama "tprm-..." e o reserva "reserva-..." (o /mfa usa o nome
 * para oferecer "Usar o app reserva"). O Supabase aceita até 10 fatores por pessoa.
 */
export type Fator = { id: string; nome: string; criado: string };

type Etapa = "fechado" | "codigoAtual" | "qr" | "feito";
type Fluxo = "trocar" | "reserva" | "tirarReserva";

const TEXTO_FLUXO: Record<Fluxo, { titulo: string; feito: string }> = {
  trocar: { titulo: "Trocar o app autenticador", feito: "App autenticador trocado. O app antigo não vale mais." },
  reserva: { titulo: "Adicionar app autenticador reserva", feito: "App autenticador reserva adicionado. No login, use \"Usar o app reserva\" se perder o celular." },
  tirarReserva: { titulo: "Tirar o app autenticador reserva", feito: "App autenticador reserva retirado." },
};

function toImgSrc(qr: string) {
  return qr.startsWith("data:") ? qr : `data:image/svg+xml;utf-8,${encodeURIComponent(qr)}`;
}

function Linha({ titulo, detalhe, children }: { titulo: string; detalhe: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t py-4 first:border-t-0">
      <div>
        <p className="text-sm font-semibold">{titulo}</p>
        <p className="text-xs text-muted-foreground">{detalhe}</p>
      </div>
      {children}
    </div>
  );
}

function Aviso({ tipo, texto }: { tipo: "erro" | "ok"; texto: string }) {
  return tipo === "erro" ? (
    <Alert variant="destructive" role="alert">
      <AlertCircle aria-hidden="true" />
      <span>{texto}</span>
    </Alert>
  ) : (
    <Alert variant="success" role="status">
      <CheckCircle2 aria-hidden="true" />
      <span>{texto}</span>
    </Alert>
  );
}

const codigoValido = (c: string) => /^\d{6}$/.test(c);

export function Seguranca({
  principal,
  reserva,
  entrouEm,
  podeMudar,
}: {
  principal: Fator | null;
  reserva: Fator | null;
  entrouEm: string;
  podeMudar: boolean;
}) {
  const router = useRouter();

  // Senha
  const [senhaAberta, setSenhaAberta] = useState(false);
  const [senhaBusy, setSenhaBusy] = useState(false);
  const [senhaMsg, setSenhaMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);

  // App autenticador (trocar, reserva, tirar reserva)
  const [fluxo, setFluxo] = useState<Fluxo>("trocar");
  const [etapa, setEtapa] = useState<Etapa>("fechado");
  const [codigo, setCodigo] = useState("");
  const [novo, setNovo] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [appBusy, setAppBusy] = useState(false);
  const [appErro, setAppErro] = useState<string | null>(null);

  // Outros aparelhos
  const [sairBusy, setSairBusy] = useState(false);
  const [sairMsg, setSairMsg] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);

  async function trocarSenha(form: HTMLFormElement) {
    const dados = new FormData(form);
    const atual = String(dados.get("senha_atual") ?? "");
    const nova = String(dados.get("senha_nova") ?? "");
    const repetida = String(dados.get("senha_repetida") ?? "");
    if (!atual) return setSenhaMsg({ tipo: "erro", texto: "Digite a senha atual." });
    if (nova.length < 8) return setSenhaMsg({ tipo: "erro", texto: "A senha nova precisa de pelo menos 8 caracteres." });
    if (nova !== repetida) return setSenhaMsg({ tipo: "erro", texto: "A senha nova e a repetição não são iguais." });
    if (nova === atual) return setSenhaMsg({ tipo: "erro", texto: "A senha nova precisa ser diferente da atual." });
    setSenhaBusy(true);
    setSenhaMsg(null);
    const { error } = await createClient().auth.updateUser({ password: nova, current_password: atual });
    setSenhaBusy(false);
    if (error) {
      // Mensagem fixa: não repete o texto do servidor (pode dizer demais sobre a conta).
      const fraca = /weak|pwned|leaked|characters/i.test(error.message);
      setSenhaMsg({
        tipo: "erro",
        texto: fraca
          ? "Essa senha é fraca ou já apareceu em vazamentos. Escolha outra, mais longa."
          : "Não foi possível trocar a senha. Confira a senha atual e tente de novo.",
      });
      return;
    }
    form.reset();
    setSenhaAberta(false);
    setSenhaMsg({ tipo: "ok", texto: "Senha trocada. Use a senha nova no próximo login." });
  }

  function abrirFluxo(f: Fluxo) {
    setFluxo(f);
    setEtapa("codigoAtual");
    setCodigo("");
    setNovo(null);
    setAppErro(null);
    setSenhaMsg(null);
  }

  async function cancelarFluxo() {
    // Fator novo que não chegou a ser verificado não pode ficar pendurado.
    if (novo) await createClient().auth.mfa.unenroll({ factorId: novo.id });
    setNovo(null);
    setEtapa("fechado");
    setCodigo("");
    setAppErro(null);
  }

  /** Passo 1: confirma com um código do app que já vale (principal ou reserva). */
  async function confirmarAtual() {
    if (!codigoValido(codigo)) return setAppErro("Digite os 6 números do app.");
    setAppBusy(true);
    setAppErro(null);
    const supabase = createClient();
    // Aceita o código de qualquer app que já vale: quem perdeu o principal confirma com o reserva.
    const vigentes = [principal, reserva].filter((f): f is Fator => !!f);
    let ok = false;
    for (const f of vigentes) {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code: codigo });
      if (!error) {
        ok = true;
        break;
      }
    }
    if (!ok) {
      setAppBusy(false);
      setAppErro("Código inválido ou expirado. Aguarde o próximo código do app e tente de novo.");
      return;
    }
    setCodigo("");

    if (fluxo === "tirarReserva") {
      const { error } = reserva ? await supabase.auth.mfa.unenroll({ factorId: reserva.id }) : { error: null };
      setAppBusy(false);
      if (error) return setAppErro("Não foi possível tirar o app reserva. Tente de novo.");
      setEtapa("feito");
      router.refresh();
      return;
    }

    // Limpa cadastros abandonados (nunca verificados) antes de começar outro.
    const { data: fatores } = await supabase.auth.mfa.listFactors();
    for (const f of fatores?.all ?? []) {
      if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `${fluxo === "reserva" ? "reserva" : "tprm"}-${Date.now()}`,
    });
    setAppBusy(false);
    if (error || !data) return setAppErro("Não foi possível começar o cadastro do app. Tente de novo.");
    setNovo({ id: data.id, qr: toImgSrc(data.totp.qr_code), secret: data.totp.secret });
    setEtapa("qr");
  }

  /** Passo 2: confere o código do app novo; na troca, só então tira o antigo. */
  async function confirmarNovo() {
    if (!novo) return;
    if (!codigoValido(codigo)) return setAppErro("Digite os 6 números do app novo.");
    setAppBusy(true);
    setAppErro(null);
    const supabase = createClient();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: novo.id, code: codigo });
    if (error) {
      setAppBusy(false);
      setAppErro("Código do app novo inválido. Confira se escaneou o QR certo e tente com o próximo código.");
      return;
    }
    if (fluxo === "trocar" && principal) {
      const { error: e2 } = await supabase.auth.mfa.unenroll({ factorId: principal.id });
      if (e2) {
        setAppBusy(false);
        setNovo(null);
        setEtapa("fechado");
        setAppErro("O app novo foi cadastrado, mas o antigo não saiu. Abra de novo \"Trocar app\" para tirar o antigo.");
        router.refresh();
        return;
      }
    }
    setAppBusy(false);
    setNovo(null);
    setCodigo("");
    setEtapa("feito");
    router.refresh();
  }

  async function sairDosOutros() {
    setSairBusy(true);
    setSairMsg(null);
    const { error } = await createClient().auth.signOut({ scope: "others" });
    setSairBusy(false);
    setSairMsg(
      error
        ? { tipo: "erro", texto: "Não foi possível encerrar os outros acessos. Tente de novo." }
        : { tipo: "ok", texto: "Pronto. Os outros aparelhos vão pedir login de novo; este continua aberto." },
    );
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const bloqueado = !podeMudar;
  const fluxoAberto = etapa !== "fechado";

  return (
    <div className="space-y-4">
      {bloqueado && (
        <Alert variant="warning" role="status">
          <AlertCircle aria-hidden="true" />
          <span>Conta de visitante: a senha e o app autenticador são cuidados pelo administrador da demonstração.</span>
        </Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card className="p-5">
          <h2 className="text-lg font-semibold">Como você entra</h2>
          <div className="mt-2">
            <Linha titulo="Senha" detalhe="Para trocar, pedimos a senha atual">
              {!bloqueado && !senhaAberta && (
                <Button variant="outline" onClick={() => { setSenhaAberta(true); setSenhaMsg(null); }}>
                  Trocar senha
                </Button>
              )}
            </Linha>
            {senhaAberta && (
              <form
                className="mb-4 space-y-3 rounded-md border bg-muted/30 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  trocarSenha(e.currentTarget);
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="senha_atual">Senha atual</Label>
                  <Input id="senha_atual" name="senha_atual" type="password" autoComplete="current-password" required autoFocus />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="senha_nova">Senha nova</Label>
                  <Input id="senha_nova" name="senha_nova" type="password" autoComplete="new-password" minLength={8} required aria-describedby="senha_dica" />
                  <p id="senha_dica" className="text-xs text-muted-foreground">
                    Pelo menos 8 caracteres. Uma frase longa é mais forte e mais fácil de lembrar.
                  </p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="senha_repetida">Repita a senha nova</Label>
                  <Input id="senha_repetida" name="senha_repetida" type="password" autoComplete="new-password" minLength={8} required />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={senhaBusy}>
                    {senhaBusy ? <><Loader2 className="animate-spin" aria-hidden="true" /> Trocando...</> : "Salvar senha nova"}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => { setSenhaAberta(false); setSenhaMsg(null); }}>
                    Cancelar
                  </Button>
                </div>
              </form>
            )}
            <div aria-live="polite">{senhaMsg && <div className="mb-3"><Aviso {...senhaMsg} /></div>}</div>

            <Linha
              titulo="App autenticador (MFA)"
              detalhe={principal ? `Código de 6 dígitos pedido depois da senha. Adicionado em ${fmt(principal.criado)}` : "Nenhum app cadastrado"}
            >
              {!bloqueado && !fluxoAberto && principal && (
                <Button variant="outline" onClick={() => abrirFluxo("trocar")}>Trocar app</Button>
              )}
            </Linha>
            <Linha
              titulo="App autenticador reserva"
              detalhe={reserva ? `Adicionado em ${fmt(reserva.criado)}. Use no login se perder o celular` : "Para o caso de perder o celular"}
            >
              {!bloqueado && !fluxoAberto && principal && (
                reserva ? (
                  <Button variant="outline" onClick={() => abrirFluxo("tirarReserva")}>Tirar</Button>
                ) : (
                  <Button variant="outline" onClick={() => abrirFluxo("reserva")}>Adicionar</Button>
                )
              )}
            </Linha>

            {fluxoAberto && (
              <section aria-label={TEXTO_FLUXO[fluxo].titulo} className="mt-2 space-y-3 rounded-md border bg-muted/30 p-4">
                <h3 className="text-sm font-semibold">{TEXTO_FLUXO[fluxo].titulo}</h3>
                {etapa === "codigoAtual" && (
                  <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); confirmarAtual(); }}>
                    <p className="text-sm">Primeiro, confirme que é você: digite o código que aparece agora no app que você já usa.</p>
                    <div className="space-y-1">
                      <Label htmlFor="codigo_atual">Código do app atual</Label>
                      <Input id="codigo_atual" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo}
                        onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} className="max-w-40" autoFocus />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={appBusy}>
                        {appBusy ? <><Loader2 className="animate-spin" aria-hidden="true" /> Conferindo...</> : "Confirmar"}
                      </Button>
                      <Button type="button" variant="ghost" onClick={cancelarFluxo} disabled={appBusy}>Cancelar</Button>
                    </div>
                  </form>
                )}
                {etapa === "qr" && novo && (
                  <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); confirmarNovo(); }}>
                    <p className="text-sm">
                      {fluxo === "reserva"
                        ? "Escaneie com o app de outro aparelho (ex.: um tablet ou o celular de reserva)."
                        : "Escaneie com o app novo. O antigo continua valendo até você confirmar abaixo."}
                    </p>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={novo.qr} alt="QR code para o app autenticador" className="size-40 rounded-md border bg-white p-2" />
                    <p className="text-xs text-muted-foreground">
                      Sem câmera? Digite esta chave no app: <code className="font-mono break-all">{novo.secret}</code>
                    </p>
                    <div className="space-y-1">
                      <Label htmlFor="codigo_novo">Código do app novo</Label>
                      <Input id="codigo_novo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo}
                        onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} className="max-w-40" />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" disabled={appBusy}>
                        {appBusy ? <><Loader2 className="animate-spin" aria-hidden="true" /> Conferindo...</> : "Confirmar app novo"}
                      </Button>
                      <Button type="button" variant="ghost" onClick={cancelarFluxo} disabled={appBusy}>Cancelar</Button>
                    </div>
                  </form>
                )}
                {etapa === "feito" && (
                  <>
                    <Aviso tipo="ok" texto={TEXTO_FLUXO[fluxo].feito} />
                    <Button variant="outline" onClick={() => setEtapa("fechado")}>Fechar</Button>
                  </>
                )}
                <div aria-live="assertive">{appErro && <Aviso tipo="erro" texto={appErro} />}</div>
              </section>
            )}
            {!fluxoAberto && appErro && <Aviso tipo="erro" texto={appErro} />}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-lg font-semibold">Outros aparelhos</h2>
          <div className="mt-2">
            <Linha titulo="Este aparelho" detalhe={`Você entrou em ${entrouEm}`}>
              <span className="text-xs text-muted-foreground">Atual</span>
            </Linha>
          </div>
          {!bloqueado && (
            <div className="mt-2 space-y-3">
              <p className="text-sm">Entrou em outro computador e esqueceu de sair?</p>
              <Button variant="outline" className="w-full" onClick={sairDosOutros} disabled={sairBusy}>
                {sairBusy ? <><Loader2 className="animate-spin" aria-hidden="true" /> Encerrando...</> : "Sair dos outros aparelhos"}
              </Button>
              <div aria-live="polite">{sairMsg && <Aviso {...sairMsg} />}</div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
