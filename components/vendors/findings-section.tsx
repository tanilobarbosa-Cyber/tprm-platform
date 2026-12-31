import { ancoraRisco } from "@/lib/riscos/filtro";
import { Fragment } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import {
  addFinding,
  decideFindingExtension,
  reopenFinding,
  waiveFindingRisk,
  changeFindingSeverity,
  decideFindingException,
  extendFinding,
  linkFindingRisk,
  promoteFinding,
  setFindingStatus,
} from "@/app/painel/fornecedores/findings-actions";
import { ACTIVE_RISK_CATEGORIES, FINDING_ORIGIN, FINDING_STATUS, LEVEL_CLASS, LEVEL_LABEL, type RiskLevel } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import type { ActionProposal } from "@/components/risk/propostas";
import { ActionItem, NewActionForm, type RemediationAction } from "@/components/vendors/actions-section";
import type { EvidenceFile } from "@/lib/evidence/rules";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export type Finding = {
  id: string;
  assessment_id: string | null;
  item_position: number | null;
  control_code: string | null;
  title: string;
  description: string | null;
  answer: "nao" | "parcial" | "sim" | "na" | null;
  // 060 (C2.3): evidence review that made it fail, and whether it is a blocker control (always critical).
  review: string | null;
  is_blocker: boolean;
  severity: RiskLevel;
  origin: keyof typeof FINDING_ORIGIN;
  status: keyof typeof FINDING_STATUS;
  due_date: string;
  due_extended: boolean;
  closure_note: string | null;
  closed_at: string | null;
  created_at: string;
  risk_waiver_reason: string | null;
};

/** 098: reabertura (com o encerramento anterior) e exceção de CISO ou comitê. */
export type FindingEvent = {
  id: string;
  finding_id: string;
  kind: "reaberto" | "excecao";
  before: { status?: string; severity?: RiskLevel; closure_note?: string | null; closed_by?: string | null; closed_at?: string | null };
  after: { status?: string; severity?: RiskLevel };
  note: string;
  created_by: string;
  created_at: string;
};
/** 098 (R4): prorrogação a partir da segunda, esperando o CISO. */
export type FindingExtension = { id: string; finding_id: string; old_due: string; new_due: string; reason: string; requested_by: string };

export type FindingLink = { finding_id: string; risk_id: string };
type RiskRef = { id: string; code: string; title: string; status: string };
type Member = { user_id: string; display_name: string; is_active: boolean };
const ACTION_DONE = ["concluida", "cancelada"];

/** Menor nota (P × I) de cada gravidade: o mesmo piso de promote_finding (097) e de riskLevel. */
const FAIXA: Record<RiskLevel, number> = { critico: 20, alto: 10, medio: 5, baixo: 1 };
/**
 * Categoria sugerida pelo controle do achado. Só o que o código do controle garante; no resto, a
 * pessoa escolhe (o campo começava sempre em Segurança, mesmo em achado de privacidade).
 */
function categoriaSugerida(code: string | null): string {
  if (!code) return "";
  if (/^TP-PRI-/.test(code)) return "privacidade";
  if (/^TP-BCP-/.test(code)) return "continuidade";
  if (/^(TP|EMP)-(IAM|CRI|VUL|INC|DEV|OPS|PES)-/.test(code)) return "seguranca";
  return "";
}
const SEV_ORDER: Record<RiskLevel, number> = { critico: 0, alto: 1, medio: 2, baixo: 3 };
// Module level: the sort below calls it, so it must exist before the component body runs.
const isClosed = (f: Finding) => f.status === "encerrado" || f.status === "descartado";
const fmt = (d: string | null) => (d ? dia(d) : "–");

/**
 * Findings (achados) of a vendor: from questionnaire answers (rule v1) or manual; due date by SLA.
 * Each finding carries its remediation actions, evidence and validation inline (issue -> task, as in VRM tools).
 */
export function FindingsSection({
  vendorId,
  findings,
  links,
  events,
  extensions,
  risks,
  canEdit,
  today,
  actions,
  files,
  members,
  userId,
  canException = false,
  canExtend = false,
  proposals,
  canDecide,
}: {
  vendorId: string;
  findings: Finding[];
  links: FindingLink[];
  events: FindingEvent[];
  extensions: FindingExtension[];
  risks: RiskRef[];
  canEdit: boolean;
  today: string;
  actions: RemediationAction[];
  files: EvidenceFile[];
  members: Member[];
  userId: string;
  /** CISO or committee: lowers or discards beyond the analyst's limits (the database checks again). */
  canException?: boolean;
  /** CISO: decides from the second extension on (R4). */
  canExtend?: boolean;
  /** 107 (R15): pedidos de outro prazo; canDecide = analista. */
  proposals: ActionProposal[];
  canDecide: boolean;
}) {
  const sorted = [...findings].sort(
    (a, b) =>
      Number(isClosed(a)) - Number(isClosed(b)) ||
      SEV_ORDER[a.severity] - SEV_ORDER[b.severity] ||
      a.due_date.localeCompare(b.due_date),
  );
  const open = findings.filter((f) => !isClosed(f));
  const overdue = open.filter((f) => f.due_date < today).length;
  const openRisks = risks.filter((r) => r.status !== "encerrado");
  // R6: achado alto ou crítico tem risco aberto ligado ou motivo escrito para não ter.
  const semRisco = (f: Finding) =>
    !isClosed(f) &&
    (f.severity === "alto" || f.severity === "critico") &&
    !f.risk_waiver_reason &&
    !links.some((l) => l.finding_id === f.id && openRisks.some((r) => r.id === l.risk_id));
  const unlinked = open.filter(semRisco).length;
  const quem = (id: string | null | undefined) => members.find((m) => m.user_id === id)?.display_name ?? "alguém da equipe";
  const actionsOf = (fid: string) =>
    actions
      .filter((a) => a.finding_id === fid)
      .sort((a, b) => Number(ACTION_DONE.includes(a.status)) - Number(ACTION_DONE.includes(b.status)) || a.due_date.localeCompare(b.due_date));
  const waitingFindings = findings.filter((f) => actions.some((a) => a.finding_id === f.id && a.status === "aguardando_validacao"));

  return (
    <section id="achados" aria-labelledby="achados-title" className="scroll-mt-6 space-y-4">
      <Card className="rola-x relative overflow-x-auto p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="achados-title" className="font-semibold">Achados</h2>
          <p className="text-sm text-muted-foreground">
            {open.length} {open.length === 1 ? "aberto" : "abertos"}
            {overdue > 0 && <span className="font-medium text-destructive"> · {overdue} {overdue === 1 ? "vencido" : "vencidos"}</span>}
            {unlinked > 0 && <span className="font-medium text-destructive"> · {unlinked} {unlinked === 1 ? "grave" : "graves"} sem risco ligado</span>}
          </p>
        </div>
        {waitingFindings.length > 0 && (
          <p className="mb-3 rounded-md border border-amber-500/40 px-3 py-2 text-sm">
            <span className="font-medium">Aguardando validação:</span>{" "}
            {waitingFindings.map((f, i) => (
              <span key={f.id}>
                {i > 0 && ", "}
                <a href={`#achado-${f.id}`} className="text-primary hover:underline">{f.title}</a>
              </span>
            ))}
          </p>
        )}
        <p className="mb-3 text-sm text-muted-foreground">
          Toda resposta que falha vira achado quando a revisão da avaliação é concluída: &quot;Não&quot;, &quot;Parcial&quot;, evidência
          insuficiente ou que contradiz, e N/A recusado (regra v2: peso do controle × tier; &quot;Parcial&quot; e evidência insuficiente descem um
          nível). Achado de controle de bloqueio nasce crítico, e só CISO ou comitê o rebaixa ou descarta; rebaixar mais de um nível também pede CISO ou comitê. O prazo vem do SLA da severidade; a primeira prorrogação é do analista e, da segunda em diante, o CISO aprova. Achado alto ou crítico precisa de um risco ligado ou do motivo para não ter. Encerrar exige ação validada por outra pessoa; falso positivo é descartado por quem não registrou o achado.
        </p>
        <table className="w-full text-sm">
          <caption className="sr-only">Achados do fornecedor</caption>
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-2 font-medium">Achado</th>
              <th scope="col" className="py-2 pr-2 font-medium">Severidade</th>
              <th scope="col" className="py-2 pr-2 font-medium">Risco</th>
              <th scope="col" className="py-2 pr-2 font-medium">Prazo (SLA)</th>
              <th scope="col" className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((f) => {
              const closed = isClosed(f);
              const late = !closed && f.due_date < today;
              const linked = links.filter((l) => l.finding_id === f.id).map((l) => risks.find((r) => r.id === l.risk_id)).filter(Boolean) as RiskRef[];
              const linkable = openRisks.filter((r) => !linked.some((x) => x.id === r.id));
              const acts = actionsOf(f.id);
              const validated = acts.filter((a) => a.status === "concluida").length;
              const live = acts.filter((a) => a.status !== "cancelada").length;
              const hasWaiting = acts.some((a) => a.status === "aguardando_validacao");
              const hist = events.filter((e) => e.finding_id === f.id);
              const ext = extensions.find((e) => e.finding_id === f.id);
              const catSug = categoriaSugerida(f.control_code);
              return (
                <Fragment key={f.id}>
                <tr id={`achado-${f.id}`} className={cn("scroll-mt-6 align-top", closed && "opacity-60")}>
                  <td className="max-w-md py-2.5 pr-2">
                    <span className="font-medium">{f.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {FINDING_ORIGIN[f.origin]}
                      {f.assessment_id && (
                        <> · <Link href={`/painel/avaliacoes/${f.assessment_id}`} className="hover:underline">ver avaliação</Link></>
                      )}
                      {" · "}aberto em {fmt(f.created_at)}
                    </span>
                    {f.description && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Detalhes</summary>
                        <p className="mt-1 whitespace-pre-line text-muted-foreground">{f.description}</p>
                      </details>
                    )}
                    {closed && f.closure_note && (
                      <p className="mt-1 text-xs text-muted-foreground">{f.status === "descartado" ? "Descarte" : "Correção"}: {f.closure_note}</p>
                    )}
                    {hist.length > 0 && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Histórico ({hist.length})</summary>
                        <ul className="mt-1 space-y-1 text-muted-foreground">
                          {hist.map((e) => (
                            <li key={e.id} className="break-words">
                              {e.kind === "reaberto" ? (
                                <>
                                  Reaberto em {fmt(e.created_at)} por {quem(e.created_by)}: {e.note}
                                  <span className="block">
                                    Antes: {e.before.status === "descartado" ? "descartado" : "encerrado"} em {fmt(e.before.closed_at ?? null)} por {quem(e.before.closed_by)}. {e.before.closure_note}
                                  </span>
                                </>
                              ) : (
                                <>
                                  Exceção em {fmt(e.created_at)} por {quem(e.created_by)}:{" "}
                                  {e.after.status === "descartado"
                                    ? "achado descartado"
                                    : `severidade de ${LEVEL_LABEL[e.before.severity ?? f.severity]} para ${LEVEL_LABEL[e.after.severity ?? f.severity]}`}
                                  . {e.note}
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </td>
                  <td className="py-2.5 pr-2">
                    <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_CLASS[f.severity])}>
                      {LEVEL_LABEL[f.severity]}
                    </span>
                    {f.is_blocker && <Badge variant="warning" className="mt-1">Bloqueio</Badge>}
                    {canEdit && !closed && f.is_blocker && (
                      <span className="mt-1 block text-xs text-muted-foreground">Só CISO ou comitê rebaixa</span>
                    )}
                    {canException && !closed && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Exceção (CISO ou comitê)</summary>
                        <ActionForm action={decideFindingException.bind(null, vendorId, f.id)} className="mt-1 w-48 space-y-1">
                          <label htmlFor={`exc-${f.id}`} className="sr-only">Nova severidade</label>
                          <Select id={`exc-${f.id}`} name="severity" className="h-8 py-0 text-xs" defaultValue={f.severity}>
                            {Object.entries(LEVEL_LABEL).map(([k, l]) => (
                              <option key={k} value={k}>{l}</option>
                            ))}
                          </Select>
                          <label className="flex items-center gap-1">
                            <input type="checkbox" name="discard" className="size-3" /> Descartar o achado
                          </label>
                          <Input name="note" required minLength={10} maxLength={1000} placeholder="Justificativa (vai para a auditoria)" aria-label="Justificativa da exceção" className="h-8 text-xs" />
                          <Button type="submit" size="sm" variant="outline">Registrar</Button>
                        </ActionForm>
                      </details>
                    )}
                    {canEdit && !closed && !f.is_blocker && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Mudar</summary>
                        <ActionForm action={changeFindingSeverity.bind(null, vendorId, f.id)} className="mt-1 w-44 space-y-1">
                          <label htmlFor={`sev-${f.id}`} className="sr-only">Severidade</label>
                          <Select id={`sev-${f.id}`} name="severity" className="h-8 py-0 text-xs" defaultValue={f.severity}>
                            {Object.entries(LEVEL_LABEL).map(([k, l]) => (
                              <option key={k} value={k}>{l}</option>
                            ))}
                          </Select>
                          <Input name="reason" required minLength={10} maxLength={500} placeholder="Justificativa" aria-label="Justificativa da severidade" className="h-8 text-xs" />
                          <Button type="submit" size="sm" variant="outline">Salvar</Button>
                        </ActionForm>
                      </details>
                    )}
                  </td>
                  <td className="py-2.5 pr-2">
                    {linked.length ? (
                      linked.map((r) => (
                        <a key={r.id} href={`#${ancoraRisco(r.code)}`} className="block text-xs hover:underline">{r.code} {r.title}</a>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">Nenhum</span>
                    )}
                    {semRisco(f) && <span className="block text-xs font-medium text-destructive">Falta o risco ou o motivo</span>}
                    {!closed && !linked.some((r) => r.status !== "encerrado") && f.risk_waiver_reason && (
                      <span className="mt-1 block max-w-48 break-words text-xs text-muted-foreground">Sem risco: {f.risk_waiver_reason}</span>
                    )}
                    {canEdit && !closed && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Promover a risco</summary>
                        <ActionForm action={promoteFinding.bind(null, vendorId, f.id)} className="mt-1 w-48 space-y-1">
                          <label htmlFor={`cat-${f.id}`} className="sr-only">Categoria</label>
                          <Select id={`cat-${f.id}`} name="category" required className="h-8 py-0 text-xs" defaultValue={catSug}>
                            {!catSug && <option value="" disabled>Escolha a categoria</option>}
                            {Object.entries(ACTIVE_RISK_CATEGORIES).map(([k, l]) => (
                              <option key={k} value={k}>{l}</option>
                            ))}
                          </Select>
                          <div className="flex gap-1">
                            <Input name="likelihood" type="number" min={1} max={5} required placeholder="P" aria-label="Probabilidade (1 a 5)" className="h-8 text-xs" />
                            <Input name="impact" type="number" min={1} max={5} required placeholder="I" aria-label="Impacto (1 a 5)" className="h-8 text-xs" />
                          </div>
                          {FAIXA[f.severity] > 1 && (
                            <>
                              <Input name="note" maxLength={900} placeholder={`Motivo, se P × I ficar abaixo de ${FAIXA[f.severity]}`} aria-label={`Motivo, obrigatório se probabilidade vezes impacto ficar abaixo de ${FAIXA[f.severity]}`} className="h-8 text-xs" />
                              <p className="text-[11px] text-muted-foreground">Abaixo de {FAIXA[f.severity]}, a gravidade do achado, o CISO ou o comitê decide a nota.</p>
                            </>
                          )}
                          <Button type="submit" size="sm" variant="outline">Criar risco</Button>
                        </ActionForm>
                      </details>
                    )}
                    {canEdit && !closed && linkable.length > 0 && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Ligar a risco existente</summary>
                        <ActionForm action={linkFindingRisk.bind(null, vendorId, f.id)} className="mt-1 w-48 space-y-1">
                          <label htmlFor={`lr-${f.id}`} className="sr-only">Risco</label>
                          <Select id={`lr-${f.id}`} name="risk_id" className="h-8 py-0 text-xs" required defaultValue="">
                            <option value="" disabled>Escolha</option>
                            {linkable.map((r) => (
                              <option key={r.id} value={r.id}>{r.code} {r.title.slice(0, 40)}</option>
                            ))}
                          </Select>
                          <Button type="submit" size="sm" variant="outline">Ligar</Button>
                        </ActionForm>
                      </details>
                    )}
                    {canEdit && semRisco(f) && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Não precisa de risco</summary>
                        <ActionForm action={waiveFindingRisk.bind(null, vendorId, f.id)} className="mt-1 w-48 space-y-1">
                          <Input name="reason" required minLength={10} maxLength={1000} placeholder="Por que não vira risco" aria-label="Motivo para não ter risco ligado" className="h-8 text-xs" />
                          <Button type="submit" size="sm" variant="outline">Registrar motivo</Button>
                        </ActionForm>
                      </details>
                    )}
                  </td>
                  <td className={cn("whitespace-nowrap py-2.5 pr-2 tabular-nums", late && "font-medium text-destructive")}>
                    {fmt(f.due_date)}
                    {late && <span className="block text-xs">vencido</span>}
                    {f.due_extended && <span className="block text-xs text-muted-foreground">prorrogado</span>}
                    {ext && <span className="block whitespace-normal text-xs font-normal text-muted-foreground">pedido até {fmt(ext.new_due)}</span>}
                    {canEdit && !closed && !ext && (
                      <details className="mt-1 text-xs font-normal text-foreground">
                        <summary className="cursor-pointer text-primary">Prorrogar</summary>
                        <ActionForm action={extendFinding.bind(null, vendorId, f.id)} className="mt-1 w-44 space-y-1">
                          <Input name="due_date" type="date" required aria-label="Novo prazo" className="h-8 text-xs" />
                          <Input name="reason" required minLength={10} maxLength={500} placeholder="Motivo" aria-label="Motivo da prorrogação" className="h-8 text-xs" />
                          {f.due_extended && <p className="whitespace-normal text-[11px] text-muted-foreground">Já foi prorrogado: este pedido vai para o CISO.</p>}
                          <Button type="submit" size="sm" variant="outline">{f.due_extended ? "Pedir ao CISO" : "Prorrogar"}</Button>
                        </ActionForm>
                      </details>
                    )}
                  </td>
                  <td className="py-2.5">
                    <Badge variant={closed ? "success" : f.status === "em_tratamento" ? "default" : "outline"}>{FINDING_STATUS[f.status]}</Badge>
                    {live > 0 && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {validated}/{live} {live === 1 ? "ação validada" : "ações validadas"}
                      </span>
                    )}
                    {canEdit && closed && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Reabrir</summary>
                        <ActionForm action={reopenFinding.bind(null, vendorId, f.id)} className="mt-1 w-48 space-y-1">
                          <Input name="reason" required minLength={10} maxLength={1000} placeholder="Motivo da reabertura" aria-label="Motivo da reabertura" className="h-8 text-xs" />
                          <p className="text-[11px] text-muted-foreground">O encerramento atual fica guardado no histórico.</p>
                          <Button type="submit" size="sm" variant="outline">Reabrir</Button>
                        </ActionForm>
                      </details>
                    )}
                    {canEdit && !closed && (
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Atualizar</summary>
                        <ActionForm action={setFindingStatus.bind(null, vendorId, f.id)} className="mt-1 w-48 space-y-1">
                          <label htmlFor={`st-${f.id}`} className="sr-only">Status</label>
                          <Select id={`st-${f.id}`} name="status" className="h-8 py-0 text-xs" defaultValue="encerrado">
                            {Object.entries(FINDING_STATUS)
                              .filter(([k]) => k !== f.status && !(f.is_blocker && k === "descartado"))
                              .map(([k, l]) => (
                                <option key={k} value={k}>{l}</option>
                              ))}
                          </Select>
                          <Input name="closure_note" maxLength={1000} placeholder="Correção ou motivo do descarte" aria-label="Correção ou motivo do descarte" className="h-8 text-xs" />
                          <Button type="submit" size="sm" variant="outline">Salvar</Button>
                        </ActionForm>
                      </details>
                    )}
                  </td>
                </tr>
                <tr className="border-b last:border-0">
                  <td colSpan={5} className="pb-3 pr-2">
                    {ext && (
                      <div className="mb-2 rounded-md border border-warning/40 px-3 py-2 text-sm">
                        <p className="break-words">
                          <span className="font-medium">Prorrogação esperando o CISO:</span> de {fmt(ext.old_due)} para {fmt(ext.new_due)}, pedida por {quem(ext.requested_by)}. Motivo: {ext.reason}
                        </p>
                        {canExtend && ext.requested_by !== userId && (
                          <ActionForm action={decideFindingExtension.bind(null, vendorId, ext.id)} className="mt-2 space-y-2">
                            <Label htmlFor={`ext-${ext.id}`}>Comentário (obrigatório para recusar)</Label>
                            <Input id={`ext-${ext.id}`} name="note" maxLength={1000} />
                            <div className="flex flex-wrap gap-2">
                              <Button type="submit" size="sm" name="decisao" value="aprovar">Aprovar prorrogação</Button>
                              <Button type="submit" size="sm" variant="outline" name="decisao" value="recusar">Recusar</Button>
                            </div>
                          </ActionForm>
                        )}
                      </div>
                    )}
                    <details open={!closed || hasWaiting} className="rounded-md bg-muted/30 px-3 py-2">
                      <summary className="cursor-pointer text-xs font-medium text-primary">
                        Plano de ação deste achado ({acts.length === 0 ? "nenhuma ação" : `${acts.length} ${acts.length === 1 ? "ação" : "ações"}`})
                        {hasWaiting && <span className="ml-2 text-warning-text">· evidência para validar</span>}
                      </summary>
                      <div className="mt-2 space-y-2">
                        {acts.map((a) => (
                          <ActionItem key={a.id} vendorId={vendorId} action={a} files={files} members={members} userId={userId} isStaff={canEdit} today={today} proposals={proposals} canDecide={canDecide} />
                        ))}
                        {acts.length === 0 && !closed && (
                          <p className="text-xs text-muted-foreground">Sem ação ainda. O achado só encerra com uma ação validada por outra pessoa.</p>
                        )}
                        {canEdit && !closed && (
                          <NewActionForm vendorId={vendorId} briefRequired={f.item_position == null} target={`f:${f.id}`} members={members} idPrefix={`act-${f.id}`} />
                        )}
                      </div>
                    </details>
                  </td>
                </tr>
                </Fragment>
              );
            })}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-muted-foreground">
                  Nenhum achado. Eles aparecem quando a revisão de uma avaliação é concluída.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>

      {canEdit && (
        <Card className="p-5">
          <h2 className="font-semibold">Registrar achado manual</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Para o que não veio do questionário (ex.: reunião, evidência, notícia). Use só dados sintéticos.
          </p>
          <ActionForm action={addFinding.bind(null, vendorId)} className="mt-4 grid gap-4 sm:grid-cols-[1fr_12rem]">
            <div className="space-y-2">
              <Label htmlFor="finding-title">Achado</Label>
              <Input id="finding-title" name="title" required minLength={3} maxLength={200} placeholder="Ex.: backup sem teste de restauração" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="finding-severity">Severidade</Label>
              <Select id="finding-severity" name="severity" defaultValue="medio">
                {Object.entries(LEVEL_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="finding-description">Descrição (opcional)</Label>
              <Textarea id="finding-description" name="description" maxLength={2000} />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" variant="outline">Registrar achado</Button>
            </div>
          </ActionForm>
        </Card>
      )}
    </section>
  );
}
