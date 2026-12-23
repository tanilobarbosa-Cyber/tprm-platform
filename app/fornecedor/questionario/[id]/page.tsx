import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { FlashError } from "@/components/ui/flash-error";
import { Brand } from "@/components/brand";
import { Card } from "@/components/ui/card";
import { QuestionnaireForm } from "@/components/portal/questionnaire-form";
import type { AnswerFile } from "@/lib/evidence/rules";
import { createClient } from "@/lib/supabase/server";
import { ANSWER_LABEL, DOMAIN, INTEGRATION_ANSWERS, INTEGRATION_SCENARIOS } from "@/lib/vendors/labels";
import { dia } from "@/lib/datas";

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
  if (!claims?.claims?.sub) redirect("/fornecedor/entrar");
  const { data } = await supabase.rpc("vendor_assessment_open", { p_assessment: id });
  const q = data as Q | null;
  if (!q) notFound();

  const readOnly = !q.editable;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Brand className="text-sm" />
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-4" aria-hidden="true" /> Portal do fornecedor
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <Link href="/fornecedor#questionarios" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" /> Voltar ao portal
        </Link>
        <div>
          <p className="text-sm text-muted-foreground">{q.vendor}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{q.questionnaire}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Olá, {q.contact_name}. Prazo: <strong className="text-foreground">até {fmt(q.due_date)}</strong>. Pode sair e voltar
            depois: o que você responde fica salvo.
          </p>
        </div>

        <FlashError key={crypto.randomUUID()} />
        {q.return_reason && (
          <Alert variant="warning" role="status">
            <CircleAlert aria-hidden="true" />
            <span>
              <strong>O analista devolveu este questionário para correção.</strong> Motivo: {q.return_reason.slice(0, 1000)}
            </span>
          </Alert>
        )}
        {(sp.ok || readOnly) && (
          <Alert variant="info" role="status">
            <CircleCheck aria-hidden="true" />
            <span>
              {readOnly
                ? q.status === "enviado" || q.status === "em_andamento"
                  ? "O prazo deste questionário venceu. Fale com o analista para prorrogar."
                  : "Questionário enviado. Obrigado! O analista vai revisar e pode pedir complementos. Abaixo, suas respostas (só leitura)."
                : "Respostas salvas."}
            </span>
          </Alert>
        )}

        {!readOnly && (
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
        />
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}
