import { loadAssessmentContacts } from "@/lib/vendors/assessment-contacts";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CircleAlert, FileDown } from "lucide-react";
import { formatBytes, type AnswerFile } from "@/lib/evidence/rules";
import { AppShell } from "@/components/app/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { ANSWER_LABEL, ASSESSMENT_STATUS, ASSESSMENT_STATUS_CLASS, DOMAIN, effectiveStatus, ANY_REVIEW, EVIDENCE_REVIEW, NA_REVIEW, INTEGRATION_ANSWERS, MANDATORY_EFFECTS, MANDATORY_RESULTS, ROLE_LABEL } from "@/lib/vendors/labels";
import { reviewAnswers } from "../../fornecedores/risk-profile-actions";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../../LogoutButton";
import { cancelAssessment, concludeWithOpenIntegration, extendAssessment, openMandatoryRisk, requestComplement, reviewAssessment, returnAssessment, sendAssessment } from "../actions";
import { dia, diaHora, hojeISO, somarDias } from "@/lib/datas";
import { ComplementBar, ComplementProvider, ComplementToggle } from "@/components/vendors/complement-picker";
import { ActionForm } from "@/components/ui/action-form";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { Alert } from "@/components/ui/alert";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Avaliação" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt = (d: string | null) => (d ? dia(d) : "–");
type Item = { position: number; domain: string; code: string; question: string; refs: string[]; weight: number; gate_question: string | null; detail_label: string | null };
type Complement = {
  id: string;
  positions: number[];
  reason: string;
  requested_role: string;
  requested_at: string;
  due_before: string;
  due_after: string;
  vendor_notes: Record<string, string>;
  /** O que o analista pediu em cada pergunta (migração 082); vazio em pedido anterior a ela. */
  position_notes: Record<string, string> | null;
  status: "aberto" | "respondido" | "cancelado";
  closed_at: string | null;
};
const COMPLEMENT_STATUS: Record<Complement["status"], string> = {
  aberto: "Aguardando o fornecedor",
  respondido: "Respondido",
  cancelado: "Cancelado",
};
type Review = { position: number; verdict: string; note: string | null; reviewed_at: string };
type Answer = {
  position: number;
  answer: string;
  comment: string | null;
  evidence_note: string | null;
  na_justification: string | null;
  gate_answer: string | null;
  detail: string | null;
};

export default async function AvaliacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();
  const staff = role === "admin" || role === "analyst";

  const { data: a } = await supabase
    .from("assessments")
    .select("id, questionnaire_id, vendor_id, due_date, status, token_expires_at, link_version, sent_at, first_opened_at, last_activity_at, submitted_at, closed_at, status_reason, is_demo")
    .eq("id", id)
    .maybeSingle();
  if (!a) notFound();
  // Contato da avaliação (039): lido só pela função, e só por analista, admin e Encarregado.
  const contact = (await loadAssessmentContacts(supabase, role, [id])).get(id) ?? null;
  const [{ data: v }, { data: q }, { data: it }, { data: an }, { data: rv }] = await Promise.all([
    supabase.from("vendors").select("id, name, integration_effective, integration_divergent, integration_answer_analyst, integration_answer_vendor, tier_provisional").eq("id", a.vendor_id).maybeSingle(),
    supabase.from("questionnaires").select("id, name").eq("id", a.questionnaire_id).maybeSingle(),
    supabase.from("questionnaire_items").select("position, domain, code, question, refs, weight, gate_question, detail_label").eq("questionnaire_id", a.questionnaire_id).order("position"),
    supabase.from("assessment_answers").select("position, answer, comment, evidence_note, na_justification, gate_answer, detail").eq("assessment_id", id),
    supabase.from("answer_reviews").select("position, verdict, note, reviewed_at").eq("assessment_id", id),
  ]);
  // File evidence per answer (migration 023). Missing table = older database: list stays empty.
  const { data: af } = await supabase.from("answer_evidence_files").select("id, position, file_name, size_bytes, sha256, created_at").eq("assessment_id", id).order("created_at");
  const answerFiles = (af ?? []) as AnswerFile[];
  // Pedidos de complemento por pergunta (UX-14b, migração 081), do mais novo para o mais antigo.
  const { data: cp } = await supabase
    .from("assessment_complements")
    .select("id, positions, reason, requested_role, requested_at, due_before, due_after, vendor_notes, position_notes, status, closed_at")
    .eq("assessment_id", id)
    .order("requested_at", { ascending: false });
  const complements = (cp ?? []) as Complement[];
  const lastComplement = complements[0] ?? null;
  // Who the database notifies on "enviado" (migration 012): the vendor's ACTIVE portal contacts.
  const { data: ct } = await supabase.from("vendor_contacts").select("name, email").eq("vendor_id", a.vendor_id).eq("active", true).order("name");
  const contacts = (ct ?? []) as { name: string; email: string }[];
  const contactHasPortal = !contact || contacts.some((c) => c.email.toLowerCase() === contact.contact_email.toLowerCase());
  // Delivery status per portal contact (migration 022). Missing function = older database: just hide the card.
  const { data: dl } = a.status === "rascunho" ? { data: [] } : await supabase.rpc("assessment_delivery", { p_assessment: id });
  const delivery = (dl ?? []) as { contact_name: string; contact_email: string; notified_at: string; email_status: string; emailed_at: string | null; read_at: string | null }[];
  // Mandatory controls (migration 031). Missing function = older database: section hidden.
  const { data: ms } = await supabase.rpc("mandatory_status", { p_assessment: id });
  const mandatory = (ms ?? []) as { item_position: number | null; code: string; title: string; effect: keyof typeof MANDATORY_EFFECTS; answer: string | null; review_verdict: string | null; result: keyof typeof MANDATORY_RESULTS; risk_id: string | null; risk_status: string | null }[];
  const integrationOpen = v?.integration_effective === "nao_sei";
  const reviews = (rv ?? []) as Review[];
  const canReview = staff && a.status === "em_revisao";
  const canComplement = staff && (a.status === "respondido" || a.status === "em_revisao");
  // UX-14c: prazo do pedido já preenchido (o mesmo padrão do banco: o prazo atual ou hoje + 7, o que for maior).
  const hoje = hojeISO();
  const dueDefault = a.due_date && a.due_date > somarDias(hoje, 7) ? (a.due_date > somarDias(hoje, 60) ? somarDias(hoje, 60) : a.due_date) : somarDias(hoje, 7);
  // UX-2, item 13: quais perguntas ainda precisam de parecer para concluir (a mesma lista da trava, migração 077).
  const { data: pend } = canReview ? await supabase.rpc("assessment_pending_review_positions", { p_assessment: id }) : { data: [] };
  const pending = (pend ?? []) as number[];
  const items = (it ?? []) as Item[];
  const answers = (an ?? []) as Answer[];
  // Respostas que recebem parecer (migração 053): Sim, Parcial e N/A.
  const reviewable = answers.filter((x) => x.answer === "sim" || x.answer === "parcial" || x.answer === "na");
  const eff = effectiveStatus(a.status, a.due_date);
  const open = ["rascunho", "enviado", "em_andamento"].includes(a.status);
  const link = (await cookies()).get("portal_link")?.value;
  const counts = Object.fromEntries(Object.keys(ANSWER_LABEL).map((k) => [k, answers.filter((x) => x.answer === k).length]));
  const invite = link
    ? `Olá, ${contact?.contact_name ?? ""}.\n\nPedimos que responda o questionário de segurança "${q?.name}" até ${fmt(a.due_date)}.\n\nLink do convite (pessoal; pede login com um código enviado para este e-mail; expira no prazo): ${link}\n\nRespostas "Sim" ou "Parcial" pedem a evidência; "N/A" pede uma justificativa técnica.\n\nDúvidas: responda este e-mail.`
    : "";

  return (
    <AppShell active="/painel/avaliacoes" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href={`/painel/fornecedores/${a.vendor_id}`} label="Voltar ao fornecedor" />
          <Breadcrumbs items={[{ label: "Avaliações", href: "/painel/avaliacoes" }, { label: v?.name ?? "Avaliação" }]} />
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{v?.name}</h1>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", ASSESSMENT_STATUS_CLASS[eff])}>{ASSESSMENT_STATUS[eff]}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            <Link href={`/painel/questionarios/${a.questionnaire_id}`} className="hover:underline">{q?.name}</Link> {contact && <> · contato {contact.contact_name} ({contact.contact_email})</>} · prazo {fmt(a.due_date)}
          </p>
        </div>

        <FlashMessage ok={sp.ok} />

        {link && (
          <Card className="space-y-3 border-primary p-5">
            <h2 className="font-semibold">Enviado ao fornecedor</h2>
            {contacts.length > 0 ? (
              <p className="text-sm">
                Pronto: o portal avisou no sino e por e-mail {contacts.length === 1 ? "o contato" : `os ${contacts.length} contatos`} do
                fornecedor (veja o status de cada um em &quot;Envio ao fornecedor&quot;, abaixo). Eles entram em <code>/fornecedor/entrar</code> com um
                código no e-mail e respondem por lá. <strong>Não precisa enviar nada.</strong>
              </p>
            ) : (
              <p className="text-sm text-destructive">
                Este fornecedor não tem contato ativo no portal, então ninguém foi avisado. Cadastre um contato em{" "}
                <Link href={`/painel/fornecedores/${a.vendor_id}#contatos`} className="underline">Contatos do portal</Link> ou envie o link abaixo.
              </p>
            )}
            {contacts.length > 0 && !contactHasPortal && (
              <p className="text-sm text-warning">
                O contato desta avaliação ({contact?.contact_email}) não tem acesso ao portal e não recebeu aviso. Cadastre-o como contato ou envie o link abaixo.
              </p>
            )}
            <h3 className="pt-2 text-sm font-medium">Link do convite (aparece só agora)</h3>
            <p className="text-sm text-muted-foreground">
              O link não dá acesso sozinho: leva ao login do portal com código no e-mail, então só um contato
              cadastrado do fornecedor responde. O sistema não guarda o convite em texto: se perder, gere outro (o anterior para de funcionar).
              E-mails só saem para os contatos do portal; endereços de demonstração (example.com) nunca recebem.
            </p>
            <Input readOnly value={link} aria-label="Link do fornecedor" className="font-mono text-xs" />
            <Label htmlFor="invite" className="text-xs">Modelo de convite</Label>
            <Textarea id="invite" readOnly value={invite} rows={8} className="text-xs" />
          </Card>
        )}

        {delivery.length > 0 && (
          <Card className="rola-x relative overflow-x-auto p-5">
            <h2 className="font-semibold">Envio ao fornecedor</h2>
            <p className="mb-3 text-sm text-muted-foreground">Quem o portal avisou quando a avaliação foi enviada, e o que aconteceu com cada aviso.</p>
            <table className="w-full text-sm">
              <caption className="sr-only">Status do aviso por contato do portal</caption>
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Contato do portal</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Avisado no sino</th>
                  <th scope="col" className="py-2 pr-3 font-medium">E-mail</th>
                  <th scope="col" className="py-2 font-medium">Abriu o aviso</th>
                </tr>
              </thead>
              <tbody>
                {delivery.map((d, i) => (
                  <tr key={i} className="border-b last:border-0">
                    <td className="py-2 pr-3">{d.contact_name} <span className="text-xs text-muted-foreground">{d.contact_email}</span></td>
                    <td className="py-2 pr-3 tabular-nums">{fmt(d.notified_at)}</td>
                    <td className="py-2 pr-3">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", EMAIL_STATUS[d.email_status]?.cls ?? "bg-muted")}>
                        {EMAIL_STATUS[d.email_status]?.label ?? d.email_status}
                      </span>
                      {d.emailed_at && d.email_status === "enviado" && <span className="ml-2 text-xs text-muted-foreground">{fmt(d.emailed_at)}</span>}
                    </td>
                    <td className="py-2">{d.read_at ? `Sim, ${fmt(d.read_at)}` : <span className="text-muted-foreground">ainda não</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Enviado" value={fmt(a.sent_at)} note={a.link_version > 1 ? `${a.link_version}º link` : a.link_version ? "1º link" : "ainda não"} />
          <Info label="Aberto pelo fornecedor" value={fmt(a.first_opened_at)} note={a.last_activity_at ? `última atividade ${fmt(a.last_activity_at)}` : "sem atividade"} />
          <Info label="Respondido" value={`${answers.length}/${items.length}`} note={a.submitted_at ? `enviado em ${fmt(a.submitted_at)}` : "não enviado"} />
          <Info label="Respostas" value={`${counts.sim} sim · ${counts.parcial} parc.`} note={`${counts.nao} não · ${counts.na} N/A`} />
        </div>
        {a.status_reason && <p className="text-sm text-muted-foreground">Último registro: {a.status_reason}</p>}
        {a.status === "concluido" && (
          <p className="text-sm">
            <Link href={`/painel/fornecedores/${a.vendor_id}/perfil-risco?avaliacao=${id}`} className="font-medium text-primary hover:underline">
              Ver o perfil de risco e registrar a decisão
            </Link>
          </p>
        )}
        {a.status === "concluido" && (
          <p className="text-sm">
            <Link href={`/painel/fornecedores/${a.vendor_id}#achados`} className="font-medium text-primary hover:underline">
              Ver os achados gerados por esta avaliação
            </Link>
          </p>
        )}

        {staff && (
          <div className="grid gap-4 lg:grid-cols-3">
            {open && (
              <Card className="space-y-3 p-5">
                <h2 className="font-semibold">{a.status === "rascunho" ? "Enviar ao fornecedor" : "Reenviar convite"}</h2>
                <p className="text-sm text-muted-foreground">
                  {a.status === "rascunho"
                    ? "Gera o convite do fornecedor, válido até o fim do prazo. O link leva ao login do portal, com código no e-mail cadastrado."
                    : "Gera um convite novo e invalida o anterior (por exemplo, se o contato perdeu o e-mail). O fornecedor continua entrando com o código no e-mail cadastrado."}
                </p>
                <ActionForm action={sendAssessment.bind(null, id)}>
                  <Button type="submit">{a.status === "rascunho" ? "Gerar convite" : "Gerar novo convite"}</Button>
                </ActionForm>
              </Card>
            )}
            {open && (
              <Card className="p-5">
                <h2 className="font-semibold">Prorrogar prazo</h2>
                <ActionForm action={extendAssessment.bind(null, id)} className="mt-3 space-y-2">
                  <Label htmlFor="due_date" className="text-xs">Novo prazo</Label>
                  <Input id="due_date" name="due_date" type="date" required />
                  <Label htmlFor="ext-reason" className="text-xs">Justificativa (mín. 10 caracteres)</Label>
                  <Input id="ext-reason" name="reason" required minLength={10} maxLength={500} />
                  <Button type="submit" variant="outline" size="sm">Prorrogar</Button>
                </ActionForm>
              </Card>
            )}
            {(a.status === "respondido" || a.status === "em_revisao") && (
              <Card className="space-y-3 p-5">
                <h2 className="font-semibold">Revisão</h2>
                <p className="text-sm text-muted-foreground">Ao iniciar a revisão, o convite do fornecedor é revogado. Durante a revisão, dê o parecer de cada &quot;Sim&quot;, &quot;Parcial&quot; ou &quot;N/A&quot; na tabela abaixo ({reviewable.filter((x) => reviews.some((y) => y.position === x.position)).length} de {reviewable.length} feitos). O parecer é obrigatório nos controles de bloqueio ou obrigatórios e em toda resposta de fornecedor Tier 1 ou 2: sem ele, Concluir é recusado. Ao concluir, cada &quot;Não&quot; ou &quot;Parcial&quot; vira um achado com prazo pelo SLA.</p>
                {a.status === "em_revisao" && pending.length > 0 && (
                  <Alert variant="warning" role="status">
                    <CircleAlert aria-hidden="true" />
                    <span>
                      {pending.length === 1 ? "Falta 1 parecer" : `Faltam ${pending.length} pareceres`} para concluir:{" "}
                      {pending.slice(0, 12).map((n, k) => (
                        <span key={n}>
                          {k > 0 && ", "}
                          <a href={`#q${n}`} className="underline">pergunta {n}</a>
                        </span>
                      ))}
                      {pending.length > 12 ? ` e mais ${pending.length - 12}.` : "."}
                    </span>
                  </Alert>
                )}
                <div className="flex flex-wrap gap-2">
                  {a.status === "respondido" && (
                    <ActionForm action={reviewAssessment.bind(null, id, "iniciar")}>
                      <ConfirmSubmit
                        size="sm"
                        label="Iniciar revisão"
                        title="Iniciar a revisão?"
                        consequence="O fornecedor deixa de poder mudar as respostas. Para ele corrigir algo depois, só devolvendo com motivo."
                        confirmLabel="Iniciar revisão"
                      />
                    </ActionForm>
                  )}
                  {a.status === "em_revisao" && !integrationOpen && (
                    <ActionForm action={reviewAssessment.bind(null, id, "concluir")}>
                      <ConfirmSubmit
                        size="sm"
                        label="Concluir"
                        title="Concluir a avaliação?"
                        consequence="A avaliação fecha e não volta para revisão. Cada resposta Não ou Parcial vira um achado com prazo pelo SLA."
                        confirmLabel="Concluir avaliação"
                      />
                    </ActionForm>
                  )}
                </div>
                <details className="rounded-md border p-3">
                  <summary className="cursor-pointer text-sm font-medium">Devolver ao fornecedor</summary>
                  <ActionForm action={returnAssessment.bind(null, id)} className="mt-3 space-y-2">
                    <label htmlFor="return-reason" className="text-sm font-medium">O que o fornecedor deve corrigir</label>
                    <Textarea id="return-reason" name="reason" required minLength={10} maxLength={1000} rows={3} aria-describedby="return-reason-help" />
                    <p id="return-reason-help" className="text-xs text-muted-foreground">
                      O fornecedor recebe este texto no portal e por e-mail, e ele fica na trilha de auditoria. Não escreva dado pessoal.
                    </p>
                    <Button type="submit" size="sm" variant="outline">Devolver com este motivo</Button>
                  </ActionForm>
                </details>
                {/* UX-14c: o pedido de complemento é feito na própria pergunta, na tabela Respostas. */}
                <p className="rounded-md border p-3 text-sm">
                  <span className="font-medium">Pedir complemento:</span> na tabela{" "}
                  <a href="#respostas" className="text-primary underline underline-offset-2">Respostas</a>, clique em &quot;Pedir complemento&quot; na
                  pergunta e escreva o que falta. Só as perguntas pedidas ficam abertas para o fornecedor.
                </p>
                {a.status === "em_revisao" && integrationOpen && (
                  <ActionForm action={concludeWithOpenIntegration.bind(null, id)} className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-950">
                    <p className="text-sm">
                      A pergunta &quot;integração entre sistemas&quot; ainda está em aberto e o tier é provisório. Você pode concluir mesmo assim; o
                      motivo fica na trilha de auditoria.
                    </p>
                    <Label htmlFor="int-reason" className="text-xs">Motivo (mín. 10 caracteres)</Label>
                    <Input id="int-reason" name="reason" required minLength={10} maxLength={1000} />
                    <ConfirmSubmit
                      size="sm"
                      label="Concluir mesmo assim"
                      title="Concluir com a integração em aberto?"
                      consequence="A avaliação fecha e não volta para revisão; o motivo fica na trilha de auditoria. Cada resposta Não ou Parcial vira um achado com prazo pelo SLA."
                      confirmLabel="Concluir avaliação"
                    />
                  </ActionForm>
                )}
              </Card>
            )}
            {!["concluido", "cancelado"].includes(a.status) && (
              <Card className="p-5">
                <h2 className="font-semibold">Cancelar</h2>
                <ActionForm action={cancelAssessment.bind(null, id)} className="mt-3 space-y-2">
                  <Label htmlFor="cancel-reason" className="text-xs">Justificativa (mín. 10 caracteres)</Label>
                  <Input id="cancel-reason" name="reason" required minLength={10} maxLength={500} />
                  <ConfirmSubmit
                    variant="outline"
                    size="sm"
                    label="Cancelar avaliação"
                    title="Cancelar a avaliação?"
                    consequence="O fornecedor perde o acesso a este questionário e a avaliação não pode ser reaberta. A justificativa fica na trilha de auditoria."
                    confirmLabel="Cancelar avaliação"
                    confirmVariant="destructive"
                  />
                </ActionForm>
              </Card>
            )}
          </div>
        )}

        {v && (v.integration_divergent || integrationOpen) && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950">
            {integrationOpen
              ? "Integração entre sistemas em aberto: o tier deste fornecedor é provisório."
              : `Integração entre sistemas divergente: analista "${INTEGRATION_ANSWERS[v.integration_answer_analyst as keyof typeof INTEGRATION_ANSWERS] ?? "—"}", fornecedor "${INTEGRATION_ANSWERS[v.integration_answer_vendor as keyof typeof INTEGRATION_ANSWERS] ?? "—"}". Vale "sim" até o analista registrar o motivo; ao concluir, vira achado.`}
          </p>
        )}

        {mandatory.length > 0 && (
          <Card id="obrigatorios" className="rola-x relative overflow-x-auto p-5">
            <h2 className="font-semibold">Controles obrigatórios da empresa</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Vieram no topo do questionário. A aprovação só sai com todos atendidos ou aceitos formalmente. Em Tier 1 e 2, &quot;Sim&quot; só
              conta com parecer &quot;comprova&quot;; em Tier 3 vale a declaração do fornecedor.
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Controle</th>
                  <th className="py-2 pr-3">Efeito</th>
                  <th className="py-2 pr-3">Resultado</th>
                  <th className="py-2">Próximo passo</th>
                </tr>
              </thead>
              <tbody>
                {mandatory.map((m) => (
                  <tr key={m.code} className="border-b last:border-0">
                    <td className="py-2 pr-3"><span className="font-mono text-xs">{m.code}</span> {m.title}</td>
                    <td className="py-2 pr-3">{MANDATORY_EFFECTS[m.effect]}</td>
                    <td className={cn("py-2 pr-3 font-medium", m.result === "atende" || m.result === "aceito" ? "text-success-text" : m.result === "nao_atende" ? "text-destructive" : "text-warning-text")}>
                      {MANDATORY_RESULTS[m.result]}
                    </td>
                    <td className="py-2 text-xs text-muted-foreground">
                      {m.result === "nao_atende" && m.effect === "eliminatorio" && "Só aprova com correção pelo fornecedor (ou veredito vetado)."}
                      {m.result === "nao_atende" && m.effect === "exige_aceite" && !m.risk_id && m.item_position !== null && staff && a.status === "concluido" && (
                        <ActionForm action={openMandatoryRisk.bind(null, id, m.item_position)}>
                          <Button type="submit" size="sm" variant="outline">Abrir risco para aceite</Button>
                        </ActionForm>
                      )}
                      {m.result === "nao_atende" && m.effect === "exige_aceite" && m.risk_id && (
                        <Link href={`/painel/fornecedores/${a.vendor_id}#riscos`} className="text-primary hover:underline">Pedir o aceite no risco</Link>
                      )}
                      {m.result === "nao_perguntado" && "Aprovado depois deste questionário, que não tem a pergunta. Envie um questionário novo."}
                      {m.result === "pendente" && "Aguardando resposta ou parecer da evidência."}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}

        {complements.length > 0 && (
          <Card id="complementos" className="space-y-3 p-5">
            <h2 className="font-semibold">Pedidos de complemento</h2>
            <ul className="divide-y">
              {complements.map((c) => (
                <li key={c.id} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">
                      {c.positions.length === 1 ? "Pergunta" : "Perguntas"}{" "}
                      {c.positions.map((n, k) => (
                        <span key={n}>
                          {k > 0 && ", "}
                          <a href={`#q${n}`} className="underline">{n}</a>
                        </span>
                      ))}
                    </span>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", c.status === "aberto" ? "bg-warning/15 text-warning-text" : c.status === "respondido" ? "bg-success/12 text-success-text" : "bg-muted text-muted-foreground")}>
                      {COMPLEMENT_STATUS[c.status]}
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    Pedido por {ROLE_LABEL[c.requested_role] ?? c.requested_role} em {diaHora(c.requested_at)}; prazo de {fmt(c.due_before)} para {fmt(c.due_after)}
                    {c.closed_at && `; fechado em ${diaHora(c.closed_at)}`}.
                  </p>
                  {Object.keys(c.position_notes ?? {}).length > 0 ? (
                    <ul className="space-y-0.5">
                      {Object.entries(c.position_notes ?? {}).map(([pos, note]) => (
                        <li key={pos}><span className="font-medium">Pergunta {pos}:</span> “{note}”</li>
                      ))}
                    </ul>
                  ) : (
                    <p>“{c.reason}”</p>
                  )}
                  {Object.keys(c.vendor_notes ?? {}).length > 0 && (
                    <ul className="space-y-0.5 text-xs">
                      {Object.entries(c.vendor_notes).map(([pos, note]) => (
                        <li key={pos}><span className="font-medium">Fornecedor, pergunta {pos}:</span> {note}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <ComplementProvider>
        <Card id="respostas" className="rola-x relative scroll-mt-4 overflow-x-auto p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Respostas</h2>
            {canReview && (
              // UX-2, item 2: um botão grava todos os pareceres de uma vez (migração 077, tudo ou nada).
              <ActionForm id="pareceres" action={reviewAnswers.bind(null, id)} className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Os pareceres desta tabela são gravados juntos.</span>
                <Button type="submit" size="sm">Salvar pareceres</Button>
              </ActionForm>
            )}
          </div>
          <table className="w-full text-sm">
            <caption className="sr-only">Respostas do fornecedor</caption>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">#</th>
                <th scope="col" className="py-2 pr-3 font-medium">Pergunta</th>
                <th scope="col" className="py-2 pr-3 font-medium">Resposta</th>
                <th scope="col" className="py-2 pr-3 font-medium">Evidência / justificativa</th>
                <th scope="col" className="py-2 font-medium">Parecer da evidência</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const x = answers.find((y) => y.position === i.position);
                const r = reviews.find((y) => y.position === i.position);
                // Migração 053: N/A também recebe parecer (aceito ou recusado).
                const reviewable = x && (x.answer === "sim" || x.answer === "parcial" || x.answer === "na");
                const reviewOptions = x?.answer === "na" ? NA_REVIEW : EVIDENCE_REVIEW;
                return (
                  <tr key={i.position} id={`q${i.position}`} data-tour={r?.verdict === "contradiz" ? "contradiz" : undefined} className="border-b align-top last:border-0">
                    <td className="py-2.5 pr-3 tabular-nums">{i.position}</td>
                    <td className="py-2.5 pr-3">
                      <span className="text-xs text-muted-foreground">{DOMAIN[i.domain]} · {i.code} · peso {i.weight}</span>
                      {i.gate_question && <span className="block text-xs text-muted-foreground">Entrada: {i.gate_question}</span>}
                      <span className="block">{i.question}</span>
                      {canComplement && <ComplementToggle position={i.position} />}
                    </td>
                    <td className="py-2.5 pr-3">
                      {x ? (
                        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", x.answer === "nao" ? "bg-destructive/10 text-destructive" : x.answer === "parcial" ? "bg-warning/15 text-warning-text" : "bg-muted")}>
                          {ANSWER_LABEL[x.answer]}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">sem resposta</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-xs">
                      {x?.gate_answer && (
                        <span className={cn("block", x.gate_answer === "nao" && "font-medium text-warning")}>
                          Entrada: {x.gate_answer === "nao" ? "Não (encerrou a pergunta; confirme no parecer)" : "Sim"}
                        </span>
                      )}
                      {x?.evidence_note && <span className="block">Evidência: {x.evidence_note}</span>}
                      {x?.detail && <span className="block">{i.detail_label ?? "Detalhe"}: {x.detail}</span>}
                      {answerFiles.filter((f) => f.position === i.position).map((f) => (
                        <a key={f.id} href={`/evidencia/${f.id}`} title={`SHA-256 ${f.sha256}`} className="mt-0.5 flex items-center gap-1 text-primary hover:underline">
                          <FileDown className="size-3" aria-hidden="true" /> {f.file_name} <span className="text-muted-foreground">({formatBytes(f.size_bytes)})</span>
                        </a>
                      ))}
                      {(x?.answer === "sim" || x?.answer === "parcial") && !answerFiles.some((f) => f.position === i.position) && (
                        <span className="mt-0.5 block font-medium text-warning">Sem arquivo anexado</span>
                      )}
                      {x?.na_justification && <span className="block">N/A: {x.na_justification}</span>}
                      {x?.comment && <span className="block text-muted-foreground">{x.comment}</span>}
                      {lastComplement?.positions.includes(i.position) && (
                        <span className="mt-1 block font-medium text-warning-text">
                          Complemento pedido em {fmt(lastComplement.requested_at)}
                          {lastComplement.position_notes?.[String(i.position)] && (
                            <span className="block font-normal text-foreground">Pedido: {lastComplement.position_notes[String(i.position)]}</span>
                          )}
                          {lastComplement.vendor_notes?.[String(i.position)] && (
                            <span className="block font-normal text-foreground">Fornecedor: {lastComplement.vendor_notes[String(i.position)]}</span>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="min-w-56 py-2.5 text-xs">
                      {r && (
                        <span className="mb-1 block">
                          <span className={cn("rounded-full px-2 py-0.5 font-medium", ANY_REVIEW[r.verdict]?.cls)}>{ANY_REVIEW[r.verdict]?.label}</span>
                          {r.note && <span className="mt-1 block text-muted-foreground">{r.note}</span>}
                        </span>
                      )}
                      {!r && reviewable && !canReview && <span className="text-muted-foreground">não revisada</span>}
                      {!reviewable && <span className="text-muted-foreground">–</span>}
                      {reviewable && canReview && (
                        <div className="space-y-1">
                          <Label htmlFor={`verdict-${i.position}`} className="sr-only">Parecer da evidência da pergunta {i.position}</Label>
                          <Select id={`verdict-${i.position}`} name={`verdict-${i.position}`} form="pareceres" defaultValue={r?.verdict ?? ""} className="h-8 text-xs">
                            <option value="">{r ? "Parecer…" : "Sem parecer"}</option>
                            {Object.entries(reviewOptions).map(([k, v]) => (
                              <option key={k} value={k}>{v.label}</option>
                            ))}
                          </Select>
                          <Label htmlFor={`note-${i.position}`} className="sr-only">Justificativa da pergunta {i.position}</Label>
                          <Input id={`note-${i.position}`} name={`note-${i.position}`} form="pareceres" defaultValue={r?.note ?? ""} maxLength={1000} placeholder="Justificativa (obrigatória se insuficiente, contradiz ou N/A recusado)" className="h-8 text-xs" />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {canReview && (
            <div className="mt-3 flex justify-end">
              <Button type="submit" size="sm" form="pareceres">Salvar pareceres</Button>
            </div>
          )}
        </Card>
        {canComplement && (
          <ComplementBar action={requestComplement.bind(null, id)} defaultDue={dueDefault} minDue={hoje} maxDue={somarDias(hoje, 60)} />
        )}
        </ComplementProvider>
      </div>
    </AppShell>
  );
}

const EMAIL_STATUS: Record<string, { label: string; cls: string }> = {
  enviado: { label: "Enviado", cls: "bg-success/12 text-success-text" },
  pendente: { label: "Na fila (sai em instantes)", cls: "bg-warning/15 text-warning-text" },
  ignorado: { label: "Não enviado (endereço de demonstração ou limite)", cls: "bg-muted text-muted-foreground" },
  erro: { label: "Falhou: confira o e-mail do contato", cls: "bg-destructive/10 text-destructive" },
};

function Info({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </Card>
  );
}
