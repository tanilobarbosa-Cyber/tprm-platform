import type { Metadata } from "next";
import { InviteLogin } from "@/components/portal/invite-login";
import { createAnonClient } from "@/lib/supabase/anon";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plano de ação", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** Convite do plano de ação (migração 055): leva ao login; a evidência é enviada no portal logado. */
export default async function PlanoInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = /^[0-9a-f]{64}$/.test(token);
  const { data } = ok ? await createAnonClient().rpc("portal_action_invite", { p_token: token }) : { data: null };
  const inv = data as { vendor: string } | null;
  return (
    <InviteLogin
      valid={!!inv}
      title="Entrar para enviar o plano de ação"
      vendor={inv?.vendor}
      detail="plano de ação"
      redirectTo="/fornecedor#acoes"
    />
  );
}
