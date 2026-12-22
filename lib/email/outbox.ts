import { after } from "next/server";
import nodemailer from "nodemailer";
import { isDemoMode } from "@/lib/demo-mode";
import { createAnonClient } from "@/lib/supabase/anon";
import { safeInternalPath } from "@/lib/security/safe-link";
import { renderEmail } from "@/lib/email/template";

// Sends the notifications outbox (migration 013) through the project's Gmail.
// Secrets (server only, Vercel > Environment Variables, type Secret):
//   GMAIL_USER, GMAIL_APP_PASSWORD  - the project Gmail and its app password
//   OUTBOX_KEY                      - from: select public.rotate_outbox_key();
//   APP_URL                         - e.g. https://seu-app.vercel.app
// Missing any of them, or DEMO_MODE=1: nothing is sent (the bell still works).

// kind e due vêm da migração 078 (assunto com prazo e botão certo por tipo de aviso).
type Row = { id: string; recipient: string; subject: string; body: string; link: string | null; kind: string | null; due: string | null };

export async function processOutbox(limit = 20): Promise<{ sent: number; failed: number }> {
  if (isDemoMode()) return { sent: 0, failed: 0 };
  const { GMAIL_USER, GMAIL_APP_PASSWORD, OUTBOX_KEY, APP_URL } = process.env;
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD || !OUTBOX_KEY || !APP_URL || !/^https:\/\//.test(APP_URL)) {
    return { sent: 0, failed: 0 };
  }
  const supabase = createAnonClient();
  const { data, error } = await supabase.rpc("claim_email_outbox", { p_key: OUTBOX_KEY, p_limit: limit });
  if (error || !data) {
    console.error("[outbox] claim", error?.message);
    return { sent: 0, failed: 0 };
  }
  const rows = data as Row[];
  if (rows.length === 0) return { sent: 0, failed: 0 };

  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
  });

  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    const url = new URL(safeInternalPath(r.link), APP_URL).toString();
    try {
      const mail = renderEmail({ kind: r.kind, title: r.subject, body: r.body, url, due: r.due });
      await transport.sendMail({
        from: { name: "Centerline", address: GMAIL_USER },
        to: r.recipient,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
      sent++;
      await supabase.rpc("mark_email_result", { p_key: OUTBOX_KEY, p_id: r.id, p_ok: true });
    } catch (err) {
      failed++;
      // Never log the recipient or the message body.
      console.error("[outbox] send failed", err instanceof Error ? err.name : "unknown");
      await supabase.rpc("mark_email_result", { p_key: OUTBOX_KEY, p_id: r.id, p_ok: false });
    }
  }
  return { sent, failed };
}

/** Sends pending e-mails after the response is sent (does not slow the user down). */
export function sendEmailsSoon() {
  after(async () => {
    try {
      await processOutbox();
    } catch (err) {
      console.error("[outbox] after", err instanceof Error ? err.name : "unknown");
    }
  });
}
