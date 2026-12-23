import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Abas } from "@/components/ui/abas";
import { Card } from "@/components/ui/card";
import { Seguranca, type Fator } from "@/components/conta/seguranca";
import { PAPEL_RESUMO, podeMudarSeguranca } from "@/lib/conta/papeis";
import { requireStaff } from "@/lib/vendors/session";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Minha conta" };

/**
 * Minha conta (UX-15, item 36, página 39 do desenho): a própria pessoa cuida do seu acesso.
 * Abas desta fatia: Segurança e Meu papel. "Avisos por e-mail" e "Aparência" chegam na UX-15b.
 * Todas as ações usam a sessão da própria pessoa no Supabase Auth (sem chave de serviço).
 */
export default async function ContaPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const [{ data: u }, { data: fatores }] = await Promise.all([supabase.auth.getUser(), supabase.auth.mfa.listFactors()]);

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
        <Abas
          label="Minha conta"
          inicial={sp.aba ?? "seguranca"}
          abas={[
            { id: "seguranca", label: "Segurança" },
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
          }}
        />
      </div>
    </AppShell>
  );
}
