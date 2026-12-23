import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Abas } from "@/components/ui/abas";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Seguranca, type Fator } from "@/components/conta/seguranca";
import { Aparencia } from "@/components/conta/aparencia";
import { FlashMessage } from "@/components/vendors/flash";
import { GRUPOS_AVISO, grupoLigado } from "@/lib/conta/avisos";
import { salvarAvisosEmail } from "./actions";
import { PAPEL_RESUMO, podeMudarSeguranca } from "@/lib/conta/papeis";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Minha conta" };

/**
 * Minha conta (UX-15, item 36, página 39 do desenho): a própria pessoa cuida do seu acesso.
 * Abas: Segurança, Meu papel (UX-15), Avisos por e-mail e Aparência (UX-15b, migração 084).
 * Todas as ações usam a sessão da própria pessoa no Supabase Auth (sem chave de serviço).
 */
export default async function ContaPage({ searchParams }: { searchParams: Promise<{ aba?: string; ok?: string }> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const [{ data: u }, { data: fatores }, { data: pref }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.auth.mfa.listFactors(),
    supabase.from("email_preferences").select("off_kinds").maybeSingle(),
  ]);
  const off: string[] = pref?.off_kinds ?? [];
  const soLeitura = !podeMudarSeguranca(role) || role === "auditor";

  const verificados = (fatores?.totp ?? []).map((f) => ({
    id: f.id,
    nome: f.friendly_name ?? "",
    criado: f.created_at,
  })) satisfies Fator[];
  const reserva = verificados.find((f) => f.nome.startsWith("reserva-")) ?? null;
  const principal = verificados.find((f) => f.id !== reserva?.id) ?? null;

  const papel = role ? ROLE_LABEL[role] : "sem papel";
  const resumo = role ? PAPEL_RESUMO[role] : undefined;
  const entrou = u.user?.last_sign_in_at
    ? new Date(u.user.last_sign_in_at).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      })
    : "—";

  const quadroPapel = (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">O que o seu papel pode fazer</h2>
      {resumo ? (
        <dl className="mt-3 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Pode</dt>
            <dd className="text-sm font-semibold">{resumo.pode}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Precisa de outra pessoa</dt>
            <dd className="text-sm font-semibold">{resumo.precisa}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Não pode</dt>
            <dd className="text-sm font-semibold">{resumo.naoPode}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-2 text-sm">Sua conta ainda não tem papel. Peça ao administrador.</p>
      )}
    </Card>
  );

  return (
    <AppShell active="/painel/conta" user={{ name, role: papel }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <Breadcrumbs items={[{ label: "Minha conta" }]} />
        <div>
          <h1 className="text-2xl font-semibold">Minha conta</h1>
          <p className="text-sm text-muted-foreground">
            {papel}, {u.user?.email ?? ""}
          </p>
        </div>
        <FlashMessage ok={sp.ok} />
        <Abas
          label="Minha conta"
          inicial={sp.aba ?? "seguranca"}
          abas={[
            { id: "seguranca", label: "Segurança" },
            { id: "avisos", label: "Avisos por e-mail" },
            { id: "aparencia", label: "Aparência" },
            { id: "papel", label: "Meu papel" },
          ]}
          paineis={{
            seguranca: (
              <div className="space-y-4">
                <Seguranca principal={principal} reserva={reserva} entrouEm={entrou} podeMudar={podeMudarSeguranca(role)} />
                {quadroPapel}
              </div>
            ),
            papel: (
              <div className="space-y-4">
                {quadroPapel}
                <Card className="p-5 text-sm">
                  <h2 className="text-lg font-semibold">Quem muda o seu papel</h2>
                  <p className="mt-2">
                    Só o administrador, em Áreas e pessoas. Toda troca de papel fica registrada na trilha de auditoria.
                  </p>
                </Card>
              </div>
            ),
            avisos: (
              <Card className="p-5">
                <form action={salvarAvisosEmail}>
                  <fieldset disabled={soLeitura}>
                    <legend className="text-lg font-semibold">O que também chega por e-mail</legend>
                    <p className="mt-1 text-sm text-muted-foreground">
                      O sino sempre mostra todos os avisos. Aqui você escolhe só o que também vai para o seu e-mail.
                    </p>
                    <ul className="mt-4 space-y-3">
                      {GRUPOS_AVISO.map((g) => (
                        <li key={g.id}>
                          <label className="flex cursor-pointer items-start gap-3">
                            <input
                              type="checkbox"
                              name="grupo"
                              value={g.id}
                              defaultChecked={grupoLigado(g, off)}
                              className="mt-1 size-4 accent-primary"
                            />
                            <span>
                              <span className="block text-sm font-semibold">{g.titulo}</span>
                              <span className="block text-xs text-muted-foreground">{g.detalhe}</span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    {soLeitura ? (
                      <p className="mt-4 text-sm">Sua conta é só de leitura: os avisos por e-mail não mudam.</p>
                    ) : (
                      <Button type="submit" className="mt-4">
                        Salvar avisos
                      </Button>
                    )}
                    <p className="mt-3 text-xs text-muted-foreground">Cada mudança fica registrada na trilha de auditoria.</p>
                  </fieldset>
                </form>
              </Card>
            ),
            aparencia: <Aparencia />,
          }}
        />
      </div>
    </AppShell>
  );
}
