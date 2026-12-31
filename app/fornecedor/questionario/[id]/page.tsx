import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { FlashError } from "@/components/ui/flash-error";
import { CabecalhoPortal } from "@/components/portal/cabecalho";
import { Card } from "@/components/ui/card";
import { QuestionnaireForm } from "@/components/portal/questionnaire-form";
import type { AnswerFile } from "@/lib/evidence/rules";
import { createClient } from "@/lib/supabase/server";
import { ANSWER_LABEL, DOMAIN, INTEGRATION_ANSWERS, INTEGRATION_SCENARIOS } from "@/lib/vendors/labels";
import { dia, diaHora } from "@/lib/datas";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { plural } from "@/lib/plural";
import { Badge } from "@/components/ui/badge";
import { GRAVIDADE, RESULTADO, tituloAcao, type Resultado } from "@/lib/portal/inicio";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questionário de segurança", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt = (d: string) => dia(d);

type Q = {
  id: string;
  vendor: string;
  questionnaire: string;
  contact_name: string;
  due_date: string;
  status: string;
  editable: boolean;
  /** Motivo da última devolução pelo analista (migração 076); só vem enquanto o questionário está aberto. */
  return_reason?: string | null;
  /** Pedido de complemento aberto (migração 081): só estas perguntas mudam. */
  complement?: {
    positions: number[];
    reason: string;
    requested_at: string;
    requested_role: string;
    due_before?: string;
    due_after: string;
    notes: Record<string, string>;
    missing: number[];
    /** O que o analista pediu em cada pergunta (migração 082); vazio em pedido anterior a ela. */
    position_notes?: Record<string, string>;
  } | null;
  /** 109 (R16): o resultado, o que falta corrigir e os complementos já fechados. */
  result?: Resultado | null;
  pending?: { id: string; title: string; due_date: string; status: string; severity: string }[];
  complements?: {
    positions: number[];
    reason: string;
    position_notes: Record<string, string>;
    notes: Record<string, string>;
    requested_at: string;
    closed_at: string | null;
    status: string;
    due_before: string;
    due_after: string;
  }[];
  items: {
    position: number;
    domain: string;
    question: string;
    evidence_hint: string | null;
    mandatory?: boolean;
    rationale?: string | null;
    na_allowed?: boolean;
    gate_question?: string | null;
    detail_label?: string | null;
  }[];
  integration?: { answer: string | null; scenarios: string[]; answered_at: string | null } | null;
  answers: {
    position: number;
    answer: string;
    comment: string | null;
    evidence_note: string | null;
    na_justification: string | null;
    gate_answer?: string | null;
    detail?: string | null;
  }[];
  files: AnswerFile[];
};

/** Questionnaire answered with the vendor contact's own session (migration 023); form redesigned in U1. */
export default async function VendorQuestionnairePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect(`/fornecedor/entrar?ir=/fornecedor/questionario/${id}`);
  const { data } = await supabase.rpc("vendor_assessment_open", { p_assessment: id });
  const q = data as Q | null;
  if (!q) notFound();

  const readOnly = !q.editable;
  // UX-14b (página 43): com pedido de complemento, a tela mostra só as perguntas pedidas.
  const comp = !readOnly && q.complement ? q.complement : null;

  return (
    <div className="min-h-dvh bg-background">
      <CabecalhoPortal contato={q.contact_name} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <Link href="/fornecedor" className="inline-flex min-h-6 items-center gap-1 text-sm font-medium text-primary-text underline underline-offset-4 print:hidden">
          <ArrowLeft className="size-4" aria-hidden="true" /> Voltar ao início
        </Link>
        {comp ? (
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Complementar {plural(comp.positions.length, "resposta", "respostas")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {q.questionnaire}, {q.vendor.replace(/\.$/, "")}. Novo prazo: <strong className="text-foreground">{fmt(comp.due_after)}</strong>
            {comp.due_before && comp.due_before !== comp.due_after ? ` (antes era ${fmt(comp.due_before)})` : ""}.
          </p>
        </div>
        ) : (
        <div>
          <p className="text-sm text-muted-foreground">{q.vendor}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{q.questionnaire}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Olá, {q.contact_name}. Prazo: <strong className="text-foreground">até {fmt(q.due_date)}</strong>. Pode sair e voltar
            depois: o que você responde fica salvo.
          </p>
        </div>
        )}

        <FlashError key={crypto.randomUUID()} />
        {comp && (
          <Card className="space-y-1 border-foreground/30 p-5">
            <p className="text-xs text-muted-foreground">
              Pedido do {ROLE_LABEL[comp.requested_role as keyof typeof ROLE_LABEL] ?? "analista"}, {diaHora(comp.requested_at)}
            </p>
            {Object.keys(comp.position_notes ?? {}).length > 0 ? (
              <p className="font-semibold">
                {comp.positions.length === 1
                  ? "O que falta está escrito na pergunta abaixo."
                  : `O que falta está escrito em cada uma das ${comp.positions.length} perguntas abaixo.`}
              </p>
            ) : (
              <p className="font-semibold">“{comp.reason.slice(0, 1000)}”</p>
            )}
          </Card>
        )}
        {q.return_reason && !comp && (
          <Alert variant="warning" role="status">
            <CircleAlert aria-hidden="true" />
            <span>
              <strong>O analista devolveu este questionário para correção.</strong> Motivo: {q.return_reason.slice(0, 1000)}
            </span>
          </Alert>
        )}
        {q.result && <ResultadoCard r={q.result} pendentes={q.pending ?? []} />}
        {(sp.ok || readOnly) && (
          <Alert variant="info" role="status">
            <CircleCheck aria-hidden="true" />
            <span>
              {readOnly
                ? q.status === "enviado" || q.status === "em_andamento"
                  ? "O prazo deste questionário venceu. Fale com o analista para prorrogar."
                  : q.status === "concluido"
                    ? q.result ? "Análise concluída. Abaixo, suas respostas (só leitura)." : "Análise concluída. O resultado ainda está em decisão, e você recebe um aviso quando sair. Abaixo, suas respostas (só leitura)."
                    : "Questionário enviado. Obrigado! O analista vai revisar e pode pedir complementos. Abaixo, suas respostas (só leitura)."
                : "Respostas salvas."}
            </span>
          </Alert>
        )}

        {!readOnly && !comp && (
          <Card className="space-y-1 p-4 text-sm text-muted-foreground print:hidden">
            <p>
              Uma seção por vez, na ordem que preferir: <strong className="text-foreground">cada resposta é salva sozinha</strong> e dá para
              parar e voltar depois. O campo
              certo aparece conforme a resposta. <strong className="text-foreground">Sim</strong> ou{" "}
              <strong className="text-foreground">Parcial</strong> pedem um arquivo de evidência e uma frase dizendo o que ele comprova;{" "}
              <strong className="text-foreground">N/A</strong> pede uma justificativa técnica.
            </p>
            <p>
              Arquivos: PDF, PNG ou JPG, até 5 MB, no máximo 3 por pergunta. Depois de enviado, o arquivo não pode ser trocado nem apagado
              (trilha de auditoria). Use só dados sintéticos nesta demonstração.
            </p>
          </Card>
        )}

        <QuestionnaireForm
          assessmentId={q.id}
          contactName={q.contact_name}
          readOnly={readOnly}
          items={q.items}
          answers={q.answers}
          files={q.files}
          integration={q.integration ? { answer: q.integration.answer, scenarios: q.integration.scenarios ?? [] } : null}
          domainLabels={DOMAIN}
          answerLabels={ANSWER_LABEL}
          integrationAnswers={INTEGRATION_ANSWERS}
          integrationScenarios={INTEGRATION_SCENARIOS}
          complement={comp ? { positions: comp.positions, notes: comp.notes ?? {}, missing: comp.missing ?? [], asks: comp.position_notes ?? {} } : null}
        />
        {(q.complements ?? []).length > 0 && <Complementos lista={q.complements!} />}
        {comp && <OutrasRespostas q={q} pedidas={comp.positions} />}
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}

/** As respostas fora do pedido de complemento, só para ler (página 43, "Ver respostas"). */
function OutrasRespostas({ q, pedidas }: { q: Q; pedidas: number[] }) {
  const outras = q.items.filter((i) => !pedidas.includes(i.position));
  return (
    <section id="todas" aria-labelledby="h-todas" className="scroll-mt-4 space-y-3">
      <h2 id="h-todas" className="text-lg font-semibold">Respostas que não mudam</h2>
      <Card className="divide-y p-0">
        {outras.map((i) => {
          const a = q.answers.find((x) => x.position === i.position);
          const fs = q.files.filter((f) => f.position === i.position);
          return (
            <div key={i.position} className="space-y-1 p-4 text-sm">
              <p className="text-xs text-muted-foreground">Pergunta {i.position} de {q.items.length}</p>
              <p className="font-medium">{i.gate_question ?? i.question}</p>
              <p>
                <span className="text-muted-foreground">Sua resposta: </span>
                <strong>{a ? (a.gate_answer === "nao" ? "Não se aplica" : ANSWER_LABEL[a.answer] ?? a.answer) : "sem resposta"}</strong>
              </p>
              {a?.evidence_note && <p className="text-muted-foreground">O que o arquivo comprova: {a.evidence_note}</p>}
              {a?.na_justification && a.gate_answer !== "nao" && <p className="text-muted-foreground">Por que não se aplica: {a.na_justification}</p>}
              {a?.comment && <p className="text-muted-foreground">Comentário: {a.comment}</p>}
              {fs.length > 0 && (
                <ul className="flex flex-wrap gap-x-4">
                  {fs.map((f) => (
                    <li key={f.id}>
                      <a href={`/evidencia/${f.id}`} className="text-primary underline underline-offset-2">{f.file_name}</a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </Card>
    </section>
  );
}

const EXPLICA: Record<Resultado["outcome"], string> = {
  aprovado: "Sua empresa foi aprovada nesta avaliação.",
  condicoes: "Sua empresa foi aprovada, e as correções abaixo precisam ser feitas no prazo.",
  nao_aprovado: "Sua empresa não foi aprovada nesta avaliação. Fale com o analista de risco pelo e-mail do convite para saber os próximos passos.",
};

/** O resultado e o que falta corrigir, do mais grave ao mais leve. A nota e o parecer são internos (R16). */
function ResultadoCard({ r, pendentes }: { r: Resultado; pendentes: NonNullable<Q["pending"]> }) {
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Resultado da avaliação</h2>
        <Badge variant={!r.current ? "outline" : r.outcome === "aprovado" ? "success" : r.outcome === "condicoes" ? "warning" : "outline"}
          className={r.current && r.outcome === "nao_aprovado" ? "border-destructive text-destructive" : undefined}>
          {RESULTADO[r.outcome].replace(/^./, (c) => c.toUpperCase())}
        </Badge>
      </div>
      <p className="text-sm">
        {r.current ? EXPLICA[r.outcome] : "Este resultado já não está valendo."} Decidido em {dia(r.decided_at)}
        {r.valid_until ? `, ${r.current ? "vale" : "valia"} até ${dia(r.valid_until)}` : ""}.
      </p>
      {pendentes.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold">O que falta corrigir</h3>
          <ul className="mt-2 divide-y border-t text-sm">
            {pendentes.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                <Link href={`/fornecedor/acao/${p.id}`} className="inline-flex min-h-6 min-w-0 items-center break-words font-medium text-primary-text underline underline-offset-4">{tituloAcao(p.title)}</Link>
                <span className="text-muted-foreground">
                  {GRAVIDADE[p.severity] ?? ""}, {p.status === "aguardando_validacao" ? "em análise" : `até ${dia(p.due_date)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhuma correção aberta desta avaliação.</p>
      )}
    </Card>
  );
}

/** Complementos já fechados: o que foi pedido, a mensagem enviada e a mudança de prazo (109, item 79). */
function Complementos({ lista }: { lista: NonNullable<Q["complements"]> }) {
  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-lg font-semibold">Complementos já pedidos</h2>
      {lista.map((k) => (
        <div key={k.requested_at} className="space-y-2 rounded-md border p-3 text-sm">
          <p className="text-xs text-muted-foreground">
            Pedido em {diaHora(k.requested_at)}{k.closed_at ? `, ${k.status === "respondido" ? "respondido" : "encerrado"} em ${diaHora(k.closed_at)}` : ""}.{" "}
            {k.due_before === k.due_after ? `Prazo mantido em ${dia(k.due_after)}.` : `O prazo passou de ${dia(k.due_before)} para ${dia(k.due_after)}.`}
          </p>
          <ul className="space-y-2">
            {k.positions.map((p) => (
              <li key={p} className="break-words">
                <p><span className="font-medium">Pergunta {p}:</span> {k.position_notes?.[p] ?? k.reason}</p>
                {k.notes?.[p] && <p className="text-muted-foreground">Sua mensagem: {k.notes[p]}</p>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Card>
  );
}
