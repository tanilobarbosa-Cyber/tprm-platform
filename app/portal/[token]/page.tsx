import type { Metadata } from "next";
import { InviteLogin } from "@/components/portal/invite-login";
import { createAnonClient } from "@/lib/supabase/anon";

export const dynamic = "force-dynamic";
// O token está na URL: sem indexação e sem enviar a URL como Referer para outros sites.
export const metadata: Metadata = { title: "Questionário de segurança", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Invite = { assessment_id: string; vendor: string; due_date: string; email_hint: string | null; contact_has_portal: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Convite do questionário (migração 055): leva ao login; responder só com o portal logado. */
export default async function PortalInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = /^[0-9a-f]{64}$/.test(token);
  const { data } = ok ? await createAnonClient().rpc("portal_invite", { p_token: token }) : { data: null };
  const inv = data as Invite | null;
  const valid = !!inv && UUID.test(inv.assessment_id);
  return (
    <InviteLogin
      valid={valid}
      title="Entrar para responder"
      vendor={inv?.vendor}
      detail={inv ? `prazo ${new Date(inv.due_date + "T00:00:00").toLocaleDateString("pt-BR")}` : undefined}
      emailHint={inv?.email_hint}
      contactHasPortal={inv?.contact_has_portal ?? true}
      redirectTo={valid ? `/fornecedor/questionario/${inv!.assessment_id}` : "/fornecedor"}
    />
  );
}
