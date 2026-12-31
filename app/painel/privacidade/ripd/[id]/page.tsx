import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Check, Minus } from "lucide-react";
import { RipdEditor } from "@/components/privacy/ripd-editor";
import { Button, buttonVariants } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { RIPD_GENERAL, type RIPD_RESULT, RIPD_SPECIFIC, RIPD_STATUS, canConcludeRipd, canFillRipd } from "@/lib/privacy/ripd";
import { esperaResposta, explicacao, mesmaPessoa } from "@/lib/privacy/ripd-lista";
import { canSeeRopa } from "@/lib/privacy/ropa";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../../LogoutButton";
import { concludeScreening, returnScreening, updateScreening } from "../actions";
import { dia, diaHora, hojeISO } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Triagem de RIPD" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Screening = Record<keyof typeof RIPD_GENERAL | keyof typeof RIPD_SPECIFIC, boolean> & {
  id: string;
  code: string;
  activity_id: string;
  activity_code: string;
  activity_name: string;
  justification: string;
  result: keyof typeof RIPD_RESULT;
  status: keyof typeof RIPD_STATUS;
  dpo_opinion: string | null;
  concluded_at: string | null;
  risk_id: string | null;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  filled_by: string | null;
  concluded_by: string | null;
  returned_at: string | null;
  returned_by: string | null;
  return_questions: string | null;
  return_answer: string | null;
  answered_at: string | null;
  answered_by: string | null;
  superseded_by: string | null;
  condition: string | null;
  condition_due: string | null;
  business_areas: { name: string; manager_id: string | null } | null;
};

export default async function RipdDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const { supabase, name, role, userId } = await requireStaff();
  const { data } = await supabase.from("ripd_screenings").select("*, business_areas(name, manager_id)").eq("id", id).maybeSingle();
  // RLS: other area or a role that does not read RIPD looks the same as not existing.
  if (!data) notFound();
  const s = data as unknown as Screening;
  const draft = s.status === "rascunho";
  const [{ data: membros }, { data: outras }] = await Promise.all([
    supabase.rpc("list_members"),
    supabase.from("ripd_screenings").select("id, code, risk_id, superseded_by, vendor_risks(status)").eq("activity_id", s.activity_id).neq("id", s.id),
  ]);
  const nome = (uid: string | null) => ((membros ?? []) as { user_id: string; display_name: string }[]).find((m) => m.user_id === uid)?.display_name ?? null;
  const irmas = (outras ?? []) as unknown as { id: string; code: string; risk_id: string | null; superseded_by: string | null; vendor_risks: { status: string } | null }[];
  const substituta = irmas.find((x) => x.id === s.superseded_by);
  const substituiu = irmas.filter((x) => x.superseded_by === s.id);
  const riscoAberto = irmas.some((x) => x.vendor_risks && x.vendor_risks.status !== "encerrado");
  const devolvida = esperaResposta(s);
  const preencheu = s.filled_by ?? s.created_by;
  const preenchiEu = preencheu === userId;
  const preenchidaPor = nome(preencheu);
  const yes = (k: keyof typeof RIPD_GENERAL | keyof typeof RIPD_SPECIFIC) => (s[k] ? "Sim" : "Não");

  const criterios = {
    g_large_scale: s.g_large_scale,
    g_significant_effect: s.g_significant_effect,
    s_new_technology: s.s_new_technology,
    s_public_monitoring: s.s_public_monitoring,
    s_automated_decision: s.s_automated_decision,
    s_sensitive_or_vulnerable: s.s_sensitive_or_vulnerable,
  };
  const r = explicacao(criterios);

  // Critérios só para ler: quem não edita o rascunho e toda triagem concluída.
  const leitura = (
    <Card className="space-y-4 p-5 text-sm">
      {[
        ["Critérios gerais", RIPD_GENERAL],
        ["Critérios específicos", RIPD_SPECIFIC],
      ].map(([t, grupo]) => (
        <div key={t as string} className="border-b pb-4 last:border-0">
          <h2 className="mb-2 font-semibold">{t as string}</h2>
          <ul className="space-y-1.5">
            {Object.entries(grupo as typeof RIPD_GENERAL | typeof RIPD_SPECIFIC).map(([k, c]) => (
              <li key={k} className="flex items-start gap-2">
                {s[k as keyof typeof criterios] ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-primary-text" aria-hidden="true" />
                ) : (
                  <Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span>
                  {c.label}
                  <span className="sr-only">: {yes(k as keyof typeof criterios)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div>
        <h2 className="mb-1 font-semibold">Justificativa</h2>
        <p className="whitespace-pre-line">{s.justification}</p>
      </div>
    </Card>
  );

  return (
    <AppShell active="/painel/privacidade/ripd" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Triagens de RIPD", href: "/painel/privacidade/ripd" }, { label: s.code }]} />
          <h1 className="text-2xl font-semibold tracking-tight">{s.activity_name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Triagem {s.code}. Área: {s.business_areas?.name ?? "sem área"}.{" "}
            {canSeeRopa(role) && (
              <Link href={`/painel/privacidade/ropa/${s.activity_id}`} className="text-primary-text underline underline-offset-2">
                Abrir a operação {s.activity_code}
              </Link>
            )}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Aberta por {nome(s.created_by) ?? "carga de demonstração"}, em {dia(s.created_at)}.
            {s.filled_by && s.filled_by !== s.created_by && ` Critérios ajustados por ${nome(s.filled_by) ?? "outra pessoa"}.`}
            {substituiu.length > 0 && ` Substitui ${substituiu.map((x) => x.code).join(", ")}.`}
          </p>
        </div>

        {s.superseded_by && (
          <Alert variant="warning">
            <p>
            Esta triagem foi substituída. Vale a{" "}
            <Link href={`/painel/privacidade/ripd/${s.superseded_by}`} className="font-medium underline underline-offset-2">
              {substituta?.code ?? "triagem seguinte"}
            </Link>
            .
            </p>
          </Alert>
        )}

        <FlashMessage ok={sp.ok} />

        {s.returned_at && (
          <Card className="space-y-3 p-5 text-sm">
            <h2 className="text-base font-semibold">{devolvida ? "O Encarregado devolveu com perguntas" : "Perguntas do Encarregado, respondidas"}</h2>
            <div>
              <p className="text-xs text-muted-foreground">{nome(s.returned_by) ?? "Encarregado"} perguntou em {diaHora(s.returned_at)}</p>
              <p className="mt-0.5 whitespace-pre-line break-words">{s.return_questions}</p>
            </div>
            {s.answered_at ? (
              <div>
                <p className="text-xs text-muted-foreground">{nome(s.answered_by) ?? "Quem preencheu"} respondeu em {diaHora(s.answered_at)}</p>
                <p className="mt-0.5 whitespace-pre-line break-words">{s.return_answer}</p>
              </div>
            ) : draft ? (
              <p className="font-medium">{canFillRipd(role) && s.returned_by !== userId ? "Responda no fim do formulário abaixo." : `Esperando a resposta de ${preenchidaPor ?? "quem preencheu"}.`}</p>
            ) : (
              <p>Concluída sem resposta registrada.</p>
            )}
          </Card>
        )}

        {draft ? (
          <RipdEditor
            key={s.updated_at}
            riscoAberto={riscoAberto}
            pedeResposta={devolvida && s.returned_by !== userId}
            conclusao={
              canConcludeRipd(role)
                ? { action: concludeScreening.bind(null, s.id), visto: s.updated_at, temGestor: !!s.business_areas?.manager_id, hoje: hojeISO() }
                : undefined
            }
            action={updateScreening.bind(null, s.id)}
            values={{ ...criterios, justification: s.justification }}
            podeEditar={canFillRipd(role)}
            leitura={leitura}
          />
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
            {leitura}
            <Card className="space-y-4 p-5">
              <div>
                <p className="text-xs text-muted-foreground">Resultado</p>
                <h2 className="text-2xl font-semibold">{s.result === "alto_risco" ? "Alto risco" : "Não é alto risco"}</h2>
                <p className="mt-2 text-sm">{r.texto}</p>
              </div>
              <div className="border-t pt-4 text-sm">
                <h3 className="font-medium">Parecer do Encarregado</h3>
                <p className="text-xs text-muted-foreground">
                  Concluída por {nome(s.concluded_by) ?? "Encarregado"}, em {s.concluded_at ? dia(s.concluded_at) : "data não registrada"}. O parecer fica na trilha.
                </p>
                <p className="mt-2 whitespace-pre-line">{s.dpo_opinion}</p>
                {s.condition && (
                  <p className="mt-2 break-words font-medium">
                    Condição: {s.condition.replace(/\.$/, "")}, até {dia(s.condition_due!)}.
                  </p>
                )}
                {mesmaPessoa(s) && (
                  <p className="mt-2 rounded-md border p-2">A mesma pessoa preencheu os critérios e concluiu a triagem.</p>
                )}
              </div>
              {s.risk_id && (
                <Link href={`/painel/riscos/${s.risk_id}`} className={buttonVariants({ variant: "outline" })}>
                  Ver o risco ligado
                </Link>
              )}
            </Card>
          </div>
        )}

        {draft && canConcludeRipd(role) && !devolvida && !preenchiEu && (
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Falta informação? Devolva com perguntas</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              A triagem continua em rascunho, e {preenchidaPor ?? "o gestor da área"} recebe o aviso para responder.
            </p>
            <ActionForm action={returnScreening.bind(null, s.id)} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="questions">Perguntas</Label>
                <Textarea id="questions" name="questions" required minLength={10} maxLength={1000} placeholder="Ex.: quantas pessoas são atingidas por mês? O fornecedor guarda cópia dos dados?" />
              </div>
              <Button type="submit" variant="outline">Devolver com perguntas</Button>
            </ActionForm>
          </Card>
        )}

        {draft && !canConcludeRipd(role) && (
          <p className="text-sm text-muted-foreground">
            Rascunho: só o Encarregado conclui a triagem, com parecer. Ele vê este rascunho na aba Para concluir.
          </p>
        )}
      </div>
    </AppShell>
  );
}
