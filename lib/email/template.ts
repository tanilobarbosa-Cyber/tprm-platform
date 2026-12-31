// E-mail com a marca Centerline (UX-3, item 35 da revisão de UX).
//
// Regras do desenho aprovado (páginas 55 a 58 de todas-as-telas-centerline.pdf) e do
// GOV.UK Notify: o assunto diz o que é e até quando; um título, o texto, um botão só;
// rodapé de mensagem automática. Nenhum dado sensível: o e-mail só leva o que já está
// no aviso do sino. Aprovação nunca acontece pelo e-mail: o botão abre a plataforma, que
// pede login com MFA.
//
// Sem dependências e só com sintaxe que o Node lê direto, para o teste em
// tests/email-template.test.mjs importar este arquivo.

export type EmailInput = {
  kind: string | null;
  title: string;
  body: string;
  url: string;
  /** Prazo da avaliação ou da ação, "AAAA-MM-DD" (claim_email_outbox, migração 078). */
  due: string | null;
};

type Copy = { heading: string; button: string; note?: string };

const COPY: Record<string, Copy> = {
  questionario_enviado: { heading: "Você foi convidado a responder um questionário", button: "Abrir o questionário", note: "Entre com este mesmo e-mail. O convite é pessoal." },
  questionario_devolvido: { heading: "O questionário voltou para ajuste", button: "Corrigir o questionário" },
  prazo_proximo: { heading: "Um prazo está chegando", button: "Continuar" },
  acao_nova: { heading: "Precisamos de uma correção", button: "Ver o plano de ação" },
  acao_devolvida: { heading: "A correção precisa de um ajuste", button: "Enviar de novo" },
  acao_validada: { heading: "Tudo certo com a sua correção", button: "Ver o registro" },
  questionario_respondido: { heading: "O questionário foi respondido", button: "Revisar respostas" },
  evidencia_recebida: { heading: "Chegou uma evidência", button: "Validar evidência" },
  revisar_risco: { heading: "Um risco precisa de revisão", button: "Revisar o risco" },
  validade_proxima: { heading: "Uma decisão ou um aceite está perto de vencer", button: "Ver o que vence", note: "Renove ou reavalie na plataforma antes da data. Depois dela, o item vence sozinho." },
  ajuda_acesso: { heading: "Alguém da equipe pediu ajuda no acesso", button: "Ver a pessoa", note: "Confirme quem é por outro canal antes de liberar um app novo. Nunca peça senha ou código." },
  app_liberado: { heading: "O administrador liberou um app autenticador novo", button: "Abrir a plataforma", note: "Se não foi você que pediu, avise o administrador agora." },
  solicitacao_recusada: { heading: "Sua solicitação de fornecedor foi recusada", button: "Ver o motivo", note: "Se ainda precisar do fornecedor, faça uma solicitação nova com o que faltou." },
  veto_fornecedor: { heading: "Um fornecedor seu foi vetado", button: "Registrar o que foi feito", note: "Bloqueie acessos e pare de enviar dados, ou comece a saída. Depois registre na plataforma." },
  aceite_recusado: { heading: "Um aceite de risco foi recusado", button: "Ver o motivo", note: "O risco segue aberto. Trate o risco ou peça o aceite de novo com o que faltou." },
  decisao_recusada: { heading: "A decisão do fornecedor foi recusada", button: "Ver a avaliação", note: "Leia o motivo na plataforma e registre a decisão de novo." },
  ripd_devolvida: { heading: "O Encarregado devolveu uma triagem com perguntas", button: "Responder", note: "A triagem só é concluída depois da sua resposta ou do parecer do Encarregado." },
  risco_novo: { heading: "Um risco está em seu nome", button: "Ver o risco", note: "Veja a nota, o prazo e o plano de ação na plataforma." },
  proposta_acao: { heading: "O dono do risco enviou uma proposta", button: "Ver a proposta", note: "Só vale depois da sua decisão na plataforma." },
  resultado_avaliacao: { heading: "O resultado da sua avaliação saiu", button: "Ver o resultado" },
  contestacao_recebida: { heading: "O fornecedor contestou uma correção", button: "Responder", note: "O prazo da correção continua valendo até a sua resposta." },
  contestacao_decidida: { heading: "Sua contestação foi respondida", button: "Ver a resposta" },
  proposta_decidida: { heading: "Sua proposta foi decidida", button: "Ver o resultado" },
  ripd_respondida: { heading: "Uma triagem de RIPD foi respondida", button: "Ver a resposta" },
  aprovacao_pendente: { heading: "Um pedido espera sua decisão", button: "Ver o pedido", note: "Nunca aprove por e-mail ou telefone: o botão só abre a plataforma, que pede seu login." },
};
const DEFAULT_COPY: Copy = { heading: "Você tem um aviso novo", button: "Abrir na plataforma" };

export const FOOTER = "Mensagem automática. Projeto de portfólio com dados sintéticos. Não responda com informação real.";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** "2026-12-27" -> "27/12". Data sem hora é dia do calendário: sem conversão de fuso. */
export function shortDay(due: string | null): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(due ?? "");
  return m ? `${m[3]}/${m[2]}` : null;
}

/** Assunto: o título do aviso e, quando houver prazo que o título ainda não diz, "até dd/mm". */
export function emailSubject(input: Pick<EmailInput, "title" | "due">): string {
  const d = shortDay(input.due);
  const title = input.title.replace(/\s+/g, " ").trim();
  const withDue = d && !/vence|até \d/i.test(title) ? `${title} · até ${d}` : title;
  return withDue.slice(0, 200);
}

export function renderEmail(input: EmailInput): { subject: string; text: string; html: string } {
  const copy = (input.kind && COPY[input.kind]) || DEFAULT_COPY;
  const subject = emailSubject(input);
  const text = [copy.heading, "", input.title, input.body, "", `${copy.button}: ${input.url}`, copy.note ?? "", "", FOOTER]
    .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
    .join("\n")
    .trim();
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:'IBM Plex Sans',Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #dbe2ea;border-radius:12px">
<tr><td style="padding:24px 24px 0">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="width:32px;height:32px;background:#0f172a;border-radius:8px;text-align:center;vertical-align:middle;color:#2dd4bf;font-size:18px;line-height:32px">&#9679;</td>
<td style="padding-left:10px;font-size:18px;font-weight:600;color:#0f172a">centerline</td>
</tr></table></td></tr>
<tr><td style="padding:20px 24px 0"><h1 style="margin:0;font-size:20px;line-height:1.3;color:#0f172a">${esc(copy.heading)}</h1></td></tr>
<tr><td style="padding:12px 24px 0;font-size:15px;line-height:1.5"><strong>${esc(input.title)}</strong></td></tr>
<tr><td style="padding:6px 24px 0;font-size:15px;line-height:1.5;color:#334155">${esc(input.body)}</td></tr>
<tr><td style="padding:20px 24px 0"><a href="${esc(input.url)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:8px">${esc(copy.button)}</a></td></tr>
${copy.note ? `<tr><td style="padding:14px 24px 0;font-size:14px;line-height:1.5;color:#334155">${esc(copy.note)}</td></tr>` : ""}
<tr><td style="padding:20px 24px 24px"><p style="margin:0;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b">${esc(FOOTER)}</p></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}
