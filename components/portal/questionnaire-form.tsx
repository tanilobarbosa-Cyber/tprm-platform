"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CircleAlert, CircleCheck, FileDown, Loader2, MessageSquarePlus, Printer, ShieldAlert } from "lucide-react";
import { AnswerFiles } from "@/components/portal/answer-files";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/field";
import { vendorSaveAnswer, vendorSaveComplementNote, vendorSaveIntegration, vendorSubmitAssessment } from "@/app/fornecedor/questionario-actions";
import { formatBytes, type AnswerFile } from "@/lib/evidence/rules";
import { MISSING_LABEL, buildSections, missingFor, passoDaAncora, passos, pendingList, resumoRespostas, sectionProgress, vizinhos, type ReviewAnswer } from "@/lib/vendors/questionnaire-review";
import { cn } from "@/lib/utils";
import { dia, hora } from "@/lib/datas";
import { plural } from "@/lib/plural";
import { RolaXFoco } from "@/components/ui/rola-x-foco";

export type QItem = {
  position: number;
  domain: string;
  question: string;
  evidence_hint: string | null;
  mandatory?: boolean;
  rationale?: string | null;
  na_allowed?: boolean;
  gate_question?: string | null;
  detail_label?: string | null;
};
type Draft = { answer: string; comment: string; evidence: string; na: string; gate: string; detail: string };
const EMPTY: Draft = { answer: "", comment: "", evidence: "", na: "", gate: "", detail: "" };
type SaveState = "idle" | "saving" | "saved" | "error";

const TYPING_DELAY_MS = 1200;
const time = (iso: string) => hora(iso);
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const day = (iso: string) => dia(iso);

/**
 * Vendor questionnaire (U1, mockups approved on 20/12/2026). Shows only the
 * field each answer needs, groups questions in sections with their own
 * progress, saves each question by itself and ends in a review step that lists
 * what still blocks sending. The rules live in the database; this screen only
 * guides (see lib/vendors/questionnaire-review.ts).
 */
export function QuestionnaireForm(props: {
  assessmentId: string;
  contactName: string;
  readOnly: boolean;
  items: QItem[];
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
  integration: { answer: string | null; scenarios: string[] } | null;
  domainLabels: Record<string, string>;
  answerLabels: Record<string, string>;
  integrationAnswers: Record<string, string>;
  integrationScenarios: Record<string, string>;
  /**
   * Pedido de complemento aberto (UX-14b, migração 081): só estas perguntas aparecem e mudam; as outras
   * ficam travadas no banco. missing = perguntas ainda sem complemento quando a página abriu.
   */
  complement?: { positions: number[]; notes: Record<string, string>; missing: number[]; asks?: Record<string, string> } | null;
}) {
  const { assessmentId, readOnly, items, files } = props;
  const [drafts, setDrafts] = useState<Record<number, Draft>>(() =>
    Object.fromEntries(
      props.answers.map((a) => [
        a.position,
        {
          answer: a.answer,
          comment: a.comment ?? "",
          evidence: a.evidence_note ?? "",
          na: a.na_justification ?? "",
          gate: a.gate_answer ?? "",
          detail: a.detail ?? "",
        },
      ]),
    ),
  );
  const [state, setState] = useState<Record<number, SaveState>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [openComment, setOpenComment] = useState<Record<number, boolean>>({});
  const [integ, setInteg] = useState(() => ({ answer: props.integration?.answer ?? "", scenarios: props.integration?.scenarios ?? [] }));
  const [integState, setIntegState] = useState<SaveState>("idle");
  const [integError, setIntegError] = useState<string | null>(null);
  const [declared, setDeclared] = useState(false);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const comp = props.complement ?? null;
  const [notes, setNotes] = useState<Record<number, string>>(() =>
    Object.fromEntries(Object.entries(comp?.notes ?? {}).map(([k, v]) => [Number(k), v])),
  );
  const noteTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  // Respostas como vieram do banco, para saber se a pergunta pedida já mudou nesta visita.
  const inicial = useRef(drafts);
  const latest = useRef(drafts);
  latest.current = drafts;

  const filesAt = useCallback((p: number) => files.filter((f) => f.position === p).length, [files]);
  const sections = useMemo(() => buildSections(items, props.domainLabels), [items, props.domainLabels]);
  const reviewAnswers: ReviewAnswer[] = Object.entries(drafts)
    .filter(([, d]) => d.answer || d.gate)
    .map(([p, d]) => ({ position: Number(p), answer: d.answer, evidence_note: d.evidence, na_justification: d.na, gate_answer: d.gate, detail: d.detail }));
  const pending = pendingList(items, reviewAnswers, filesAt, sections);
  const totalDone = items.length - pending.length;

  // UX-14 (item 37): uma seção por vez. Só leitura mostra tudo de uma vez, para ler e imprimir.
  const lista = useMemo(() => passos(sections, !readOnly), [sections, readOnly]);
  const [passo, setPasso] = useState(lista[0].id);
  const [imprimindo, setImprimindo] = useState(false);
  const umPorVez = !readOnly && !imprimindo;
  // Perguntas que já abriram prontas ficam resumidas ("Alterar resposta" abre de novo).
  const [resumidas, setResumidas] = useState<Set<number>>(() => {
    const fa = (p: number) => files.filter((f) => f.position === p).length;
    return new Set(
      props.answers
        .filter((a) => {
          const it = items.find((x) => x.position === a.position);
          return it && !readOnly && (a.answer || a.gate_answer) && missingFor(it, { ...a, evidence_note: a.evidence_note, na_justification: a.na_justification }, fa(a.position)).length === 0;
        })
        .map((a) => a.position),
    );
  });

  const ir = useCallback(
    (id: string, alvo?: string) => {
      setPasso(id);
      if (alvo?.startsWith("q-")) setResumidas((r) => {
        const n = new Set(r);
        n.delete(Number(alvo.slice(2)));
        return n;
      });
      requestAnimationFrame(() => {
        const el = document.getElementById(alvo ?? `h-${id}`);
        el?.scrollIntoView({ block: "start" });
        // Leva o foco para o título do passo (ou para a pergunta), para quem usa teclado ou leitor de tela.
        const alvoFoco = el?.querySelector<HTMLElement>("legend, h2") ?? el;
        if (alvoFoco && !alvoFoco.hasAttribute("tabindex")) alvoFoco.setAttribute("tabindex", "-1");
        alvoFoco?.focus({ preventScroll: true });
      });
    },
    [],
  );

  // Âncora antiga no endereço (#q-6, #s-dados, #revisar) abre o passo certo.
  useEffect(() => {
    const seguir = () => {
      const id = passoDaAncora(window.location.hash, sections, lista);
      if (id) ir(id, window.location.hash.slice(1).startsWith("q-") ? window.location.hash.slice(1) : undefined);
    };
    seguir();
    window.addEventListener("hashchange", seguir);
    return () => window.removeEventListener("hashchange", seguir);
  }, [sections, lista, ir]);

  // "Imprimir ou salvar em PDF": mostra todas as seções, abre a impressão e volta.
  useEffect(() => {
    if (!imprimindo) return;
    const fim = () => setImprimindo(false);
    window.addEventListener("afterprint", fim);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", fim);
    };
  }, [imprimindo]);

  const viz = vizinhos(lista, passo);
  const totalArquivos = files.length;
  const resumo = resumoRespostas(reviewAnswers, totalArquivos);
  const navPasso = umPorVez && (
    <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      {viz.antes ? (
        <Button type="button" variant="outline" onClick={() => ir(viz.antes!.id)}>
          <ArrowLeft aria-hidden="true" /> Voltar: {viz.antes.titulo}
        </Button>
      ) : <span />}
      {viz.depois && (
        <Button type="button" onClick={() => ir(viz.depois!.id)}>
          Próxima: {viz.depois.titulo} <ArrowRight aria-hidden="true" />
        </Button>
      )}
    </div>
  );
  const saving = Object.values(state).includes("saving") || integState === "saving";
  const failed = Object.values(state).includes("error") || integState === "error";

  const save = useCallback(
    async (position: number) => {
      const d = latest.current[position];
      if (!d || (!d.answer && d.gate !== "nao") || readOnly) return;
      setState((s) => ({ ...s, [position]: "saving" }));
      const res = await vendorSaveAnswer(assessmentId, position, d);
      if (res.ok) {
        setState((s) => ({ ...s, [position]: "saved" }));
        setErrors(({ [position]: _drop, ...rest }) => rest);
        setLastSaved(res.savedAt);
      } else {
        setState((s) => ({ ...s, [position]: "error" }));
        setErrors((e) => ({ ...e, [position]: res.error }));
      }
    },
    [assessmentId, readOnly],
  );

  // Flush pending text saves if the tab is hidden or closed.
  useEffect(() => {
    const flush = () => {
      for (const [p, t] of Object.entries(timers.current)) {
        clearTimeout(t);
        delete timers.current[Number(p)];
        void save(Number(p));
      }
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [save]);

  function update(position: number, patch: Partial<Draft>, now: boolean) {
    setDrafts((d) => {
      const next = { ...d, [position]: { ...(d[position] ?? EMPTY), ...patch } };
      latest.current = next;
      return next;
    });
    clearTimeout(timers.current[position]);
    if (now) {
      delete timers.current[position];
      void save(position);
    } else {
      timers.current[position] = setTimeout(() => {
        delete timers.current[position];
        void save(position);
      }, TYPING_DELAY_MS);
    }
  }

  function flushOne(position: number) {
    if (timers.current[position]) {
      clearTimeout(timers.current[position]);
      delete timers.current[position];
      void save(position);
    }
  }

  async function saveIntegration(next: { answer: string; scenarios: string[] }) {
    setInteg(next);
    if (!next.answer || readOnly) return;
    setIntegState("saving");
    const res = await vendorSaveIntegration(next.answer, next.scenarios);
    if (res.ok) {
      setIntegState("saved");
      setIntegError(null);
      setLastSaved(res.savedAt);
    } else {
      setIntegState("error");
      setIntegError(res.error);
    }
  }

  // Cartão de uma pergunta (usado nas seções e no pedido de complemento, UX-14b).
  function cartao(p: number) {
    const i = items.find((x) => x.position === p)!;
    const d = drafts[p] ?? EMPTY;
    const its = files.filter((f) => f.position === p);
    const touched = !!(d.answer || d.gate);
    const miss = touched
      ? missingFor(i, { position: p, answer: d.answer, evidence_note: d.evidence, na_justification: d.na, gate_answer: d.gate, detail: d.detail }, its.length)
      : [];
    // U2 (061): pergunta de entrada. "Não" encerra a pergunta (o banco grava N/A e o analista dá o parecer).
    const gated = !!i.gate_question;
    const closedByGate = gated && d.gate === "nao";
    const showMain = !gated || d.gate === "sim";
    const needsFile = showMain && (d.answer === "sim" || d.answer === "parcial");
    // Só leitura: a caixa de comentário vazia não aparece (homologação da UX-14, 22/12/2026).
    const showComment = showMain && (!!d.comment || (!readOnly && (d.answer === "nao" || openComment[p])));
    const pedida = !!comp?.positions.includes(p);
    const faltaComplemento = pedida && faltando(p);
    return (
      <Card key={p} id={`q-${p}`} className={cn("scroll-mt-4 space-y-3 p-4", !readOnly && miss.length > 0 && "border-warning/60")}>
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="tabular-nums">Pergunta {p} de {items.length}</span>
          {pedida ? (
            faltaComplemento ? (
              <span className="rounded bg-warning/15 px-1.5 py-0.5 font-medium text-warning-text">Falta complemento</span>
            ) : (
              <span className="rounded bg-risk-baixo/15 px-1.5 py-0.5 font-medium text-risk-baixo-text dark:bg-risk-baixo/25">Complementada</span>
            )
          ) : (
            touched && miss.length === 0 && <span className="rounded bg-risk-baixo/15 px-1.5 py-0.5 font-medium text-risk-baixo-text dark:bg-risk-baixo/25">Pronta</span>
          )}
        </p>
        {/* UX-14c (migração 082): o que o analista pediu nesta pergunta, junto dela. */}
        {pedida && comp?.asks?.[String(p)] && (
          <div className="rounded-md border-l-4 border-warning bg-warning/10 px-3 py-2 text-sm">
            <p className="text-xs font-medium text-warning-text">O analista pediu</p>
            <p>{comp.asks[String(p)]}</p>
          </div>
        )}
        {resumidas.has(p) && !imprimindo ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{gated ? i.gate_question : i.question}</p>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {pedida && <span className="w-full text-xs text-muted-foreground">Sua resposta</span>}
              <strong>{closedByGate ? "Não se aplica" : props.answerLabels[d.answer] ?? d.answer}</strong>
              {!pedida && its.map((f) => (
                <a key={f.id} href={`/evidencia/${f.id}`} className="text-primary underline underline-offset-2">{f.file_name}</a>
              ))}
              {/* Só leitura (depois do envio): sem "Alterar resposta" (homologação da UX-14c, 23/12/2026). */}
              {!readOnly && (
              <button
                type="button"
                onClick={() => setResumidas((r) => { const n = new Set(r); n.delete(p); return n; })}
                className="inline-flex min-h-10 items-center font-medium text-primary underline underline-offset-2"
              >
                Alterar resposta<span className="sr-only"> da pergunta {p}</span>
              </button>
              )}
            </p>
            {pedida && arquivosDoComplemento(p, its, needsFile)}
          </div>
        ) : (<>
        <fieldset disabled={readOnly} className="space-y-3">
          <legend className="text-sm font-medium">
            <span className="mr-1 tabular-nums text-muted-foreground">{p}.</span>
            {/* Com pergunta de entrada, ela vem primeiro; a pergunta principal só aparece com "Sim". */}
            {gated ? i.gate_question : i.question}
            {i.mandatory && (
              <span className="ml-2 inline-flex items-center gap-1 rounded bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning-text">
                <ShieldAlert className="size-3" aria-hidden="true" /> Obrigatório
              </span>
            )}
            {i.rationale && <span className="mt-1 block text-xs font-normal text-muted-foreground">Por que exigimos: {i.rationale}</span>}
          </legend>
          {gated && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={i.gate_question ?? undefined}>
                {[
                  ["sim", "Sim"],
                  ["nao", "Não"],
                ].map(([k, l]) => (
                  <label key={k} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                    <input
                      type="radio"
                      name={`g-${p}`}
                      value={k}
                      checked={d.gate === k}
                      onChange={() => update(p, k === "nao" ? { gate: k, answer: "" } : { gate: k, answer: d.answer === "na" ? "" : d.answer }, k === "nao" || !!d.answer)}
                      className="size-4"
                    />
                    {l}
                  </label>
                ))}
              </div>
              {closedByGate && (
                <p className="text-xs text-muted-foreground">
                  Pergunta encerrada: fica como &quot;não se aplica&quot;, e o analista confirma na revisão.
                </p>
              )}
            </div>
          )}
          {gated && showMain && <p className="border-l-2 border-primary/40 pl-3 text-sm font-medium">{i.question}</p>}
          {showMain && (
          <div className="flex flex-wrap gap-2">
            {Object.entries(props.answerLabels)
              .filter(([k]) => k !== "na" || (i.na_allowed !== false && !gated))
              .map(([k, l]) => (
                <label key={k} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                  <input type="radio" name={`a-${p}`} value={k} checked={d.answer === k} onChange={() => update(p, { answer: k }, !gated || !!d.gate)} className="size-4" />
                  {l}
                </label>
              ))}
          </div>
          )}
          {showMain && i.na_allowed === false && !gated && (
            <p className="text-xs text-muted-foreground">Controle de bloqueio ou obrigatório: não aceita N/A.</p>
          )}

          {needsFile && (
            <div className="space-y-1">
              <label htmlFor={`e-${p}`} className="text-xs text-muted-foreground">
                O que o arquivo comprova{i.evidence_hint && ` (ex.: ${i.evidence_hint})`}
              </label>
              <Input id={`e-${p}`} value={d.evidence} maxLength={500} onChange={(e) => update(p, { evidence: e.target.value }, false)} onBlur={() => flushOne(p)} />
            </div>
          )}
          {needsFile && i.detail_label && (
            <div className="space-y-1">
              <label htmlFor={`d-${p}`} className="text-xs text-muted-foreground">{i.detail_label}</label>
              <Textarea id={`d-${p}`} value={d.detail} maxLength={2000} rows={2} onChange={(e) => update(p, { detail: e.target.value }, false)} onBlur={() => flushOne(p)} />
            </div>
          )}
          {showMain && d.answer === "na" && i.na_allowed !== false && !gated && (
            <div className="space-y-1">
              <label htmlFor={`n-${p}`} className="text-xs text-muted-foreground">Por que não se aplica (justificativa técnica, mín. 10 caracteres)</label>
              <Input id={`n-${p}`} value={d.na} maxLength={1000} onChange={(e) => update(p, { na: e.target.value }, false)} onBlur={() => flushOne(p)} />
            </div>
          )}
          {showComment ? (
            <div className="space-y-1">
              <label htmlFor={`c-${p}`} className="text-xs text-muted-foreground">
                {d.answer === "nao" ? "Plano ou prazo para atender (opcional)" : "Comentário (opcional)"}
              </label>
              <Textarea id={`c-${p}`} value={d.comment} maxLength={2000} rows={2} onChange={(e) => update(p, { comment: e.target.value }, false)} onBlur={() => flushOne(p)} />
            </div>
          ) : (
            showMain &&
            d.answer &&
            !readOnly && (
              <button type="button" onClick={() => setOpenComment((o) => ({ ...o, [p]: true }))} className="inline-flex min-h-11 items-center gap-1 text-xs text-primary hover:underline">
                <MessageSquarePlus className="size-3" aria-hidden="true" /> Adicionar comentário
              </button>
            )
          )}
        </fieldset>

        {pedida ? arquivosDoComplemento(p, its, needsFile) : its.length > 0 && (
          <ul className="space-y-1 text-sm">
            {its.map((f) => (
              <li key={f.id}>
                <a href={`/evidencia/${f.id}`} className="inline-flex items-center gap-1.5 text-primary hover:underline">
                  <FileDown className="size-4" aria-hidden="true" /> {f.file_name}
                </a>
                <span className="ml-2 text-xs text-muted-foreground">{formatBytes(f.size_bytes)} · {day(f.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
        {needsFile && !readOnly && !pedida && <AnswerFiles assessmentId={assessmentId} position={p} alreadySent={its.length} />}

        {!readOnly && (errors[p] || miss.length > 0) && (
          <p className={cn("text-xs font-medium", errors[p] ? "text-destructive" : "text-warning")} role={errors[p] ? "alert" : undefined}>
            {errors[p] ?? capitalize(`${miss.map((m) => MISSING_LABEL[m]).join("; ")}.`)}
          </p>
        )}
        </>)}
        {pedida && !readOnly && (
          <div className="space-y-1">
            <label htmlFor={`m-${p}`} className="text-sm font-medium">Mensagem para o analista</label>
            <Textarea
              id={`m-${p}`}
              value={notes[p] ?? ""}
              maxLength={1000}
              rows={3}
              aria-describedby={`m-${p}-ajuda`}
              onChange={(e) => mudarNota(p, e.target.value)}
            />
            <p id={`m-${p}-ajuda`} className="text-xs text-muted-foreground">
              Conta como complemento com pelo menos 10 caracteres, mesmo sem mudar a resposta. Fica salva sozinha.
            </p>
            {resumidas.has(p) && errors[p] && <p className="text-xs font-medium text-destructive" role="alert">{errors[p]}</p>}
          </div>
        )}
      </Card>
    );
  }

  // Arquivos da pergunta pedida: os antigos ficam guardados e dá para anexar um novo (página 43).
  function arquivosDoComplemento(p: number, its: AnswerFile[], needsFile: boolean) {
    return (
      <div className="space-y-2">
        {its.length > 0 && (
          <>
            <p className="text-xs font-medium text-muted-foreground">Arquivos</p>
            <ul className="space-y-2">
              {its.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                  <span>
                    <a href={`/evidencia/${f.id}`} className="font-medium text-primary hover:underline">{f.file_name}</a>
                    <span className="block text-xs text-muted-foreground">{formatBytes(f.size_bytes)}, {day(f.created_at)}</span>
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">Enviado</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">O arquivo anterior fica guardado. Anexe um novo.</p>
          </>
        )}
        {needsFile && !readOnly && <AnswerFiles assessmentId={assessmentId} position={p} alreadySent={its.length} extra={3} />}
      </div>
    );
  }

  // Pergunta pedida ainda sem complemento: o banco disse que faltava, nada mudou nesta visita e a mensagem é curta.
  function faltando(p: number) {
    if (!comp?.missing.includes(p)) return false;
    const a = inicial.current[p] ?? EMPTY;
    const b = drafts[p] ?? EMPTY;
    const mudou = (Object.keys(EMPTY) as (keyof Draft)[]).some((k) => (a[k] ?? "") !== (b[k] ?? ""));
    return !mudou && (notes[p] ?? "").trim().length < 10;
  }

  function mudarNota(p: number, texto: string) {
    setNotes((n) => ({ ...n, [p]: texto }));
    clearTimeout(noteTimers.current[p]);
    noteTimers.current[p] = setTimeout(async () => {
      delete noteTimers.current[p];
      setState((s) => ({ ...s, [p]: "saving" }));
      const res = await vendorSaveComplementNote(assessmentId, p, texto);
      if (res.ok) {
        setState((s) => ({ ...s, [p]: "saved" }));
        setErrors(({ [p]: _drop, ...rest }) => rest);
        setLastSaved(res.savedAt);
      } else {
        setState((s) => ({ ...s, [p]: "error" }));
        setErrors((e) => ({ ...e, [p]: res.error }));
      }
    }, TYPING_DELAY_MS);
  }

  if (comp && !readOnly) {
    const faltam = comp.positions.filter((p) => faltando(p));
    const incompletas = pending.filter((x) => comp.positions.includes(x.position));
    const outras = items.length - comp.positions.length;
    const bloqueado = faltam.length > 0 || incompletas.length > 0;
    return (
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <p className="text-xs text-muted-foreground" role="status" aria-live="polite">
            {saving ? "Salvando…" : failed ? "Algo não foi salvo" : lastSaved ? `Salvo automaticamente às ${time(lastSaved)}` : "Cada mudança é salva sozinha"}
          </p>
          {comp.positions.map((p) => cartao(p))}
          <Card id="revisar" className="scroll-mt-4 space-y-3 p-4">
            <h2 className="font-semibold">Enviar complemento</h2>
            {bloqueado && (
              <p className="text-sm text-muted-foreground">
                {faltam.length > 0
                  ? `Falta complementar ${faltam.length === 1 ? "a pergunta" : "as perguntas"} ${faltam.join(", ")}: mude a resposta, anexe um arquivo novo ou escreva uma mensagem para o analista.`
                  : `Complete ${incompletas.length === 1 ? "a pergunta" : "as perguntas"} ${incompletas.map((x) => x.position).join(", ")} antes de enviar.`}
              </p>
            )}
            <form action={vendorSubmitAssessment.bind(null, assessmentId)} className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="declaro" value="sim" checked={declared} onChange={(e) => setDeclared(e.target.checked)} className="mt-0.5 size-4" />
                <span>
                  Eu, <strong>{props.contactName}</strong>, declaro que as respostas e os arquivos mostram os controles em vigor hoje.
                </span>
              </label>
              <Button type="submit" disabled={bloqueado || !declared || saving || failed}>Enviar complemento</Button>
            </form>
          </Card>
        </div>
        <Card className="space-y-2 p-4">
          <h2 className="font-semibold">As outras {outras} respostas</h2>
          <p className="text-sm text-muted-foreground">Já foram aceitas ou não precisam de mudança. Você pode ver, mas não editar.</p>
          <a href="#todas" className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-2">Ver respostas</a>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <RolaXFoco />
      <nav aria-label="Seções do questionário" className="min-w-0 md:sticky md:top-4 md:self-start print:hidden">
        <Card className="space-y-3 p-3">
          <div className="text-xs text-muted-foreground" role="status" aria-live="polite">
            {readOnly ? (
              "Somente leitura"
            ) : saving ? (
              <span className="flex items-center gap-1"><Loader2 className="size-3 animate-spin" aria-hidden="true" /> Salvando…</span>
            ) : failed ? (
              <span className="flex items-center gap-1 text-destructive"><CircleAlert className="size-3" aria-hidden="true" /> Algo não foi salvo</span>
            ) : lastSaved ? (
              <span className="flex items-center gap-1"><CircleCheck className="size-3 text-success" aria-hidden="true" /> Salvo automaticamente às {time(lastSaved)}</span>
            ) : (
              "Cada resposta é salva sozinha"
            )}
          </div>
          <div>
            <p className="mb-1.5 text-sm font-semibold tabular-nums">{totalDone} de {items.length} prontas</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={totalDone} aria-valuemin={0} aria-valuemax={items.length} aria-label="Perguntas prontas para enviar">
              <div className="h-full rounded-full bg-primary" style={{ width: `${items.length ? (totalDone / items.length) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="rola-x relative overflow-x-auto md:overflow-visible">
          <ol className="flex gap-1 text-sm md:flex-col">
            <li className="shrink-0">
              <a
                href="#integracao"
                aria-current={umPorVez && passo === "integracao" ? "step" : undefined}
                onClick={(e) => { if (umPorVez) { e.preventDefault(); ir("integracao"); } }}
                className="flex min-h-10 items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted aria-[current=step]:bg-primary/10 aria-[current=step]:font-semibold"
              >
                <span>Integração</span>
                <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">{integ.answer ? "Pronta" : "0 de 1"}</span>
              </a>
            </li>
            {sections.map((s) => {
              const pr = sectionProgress(s, items, reviewAnswers, filesAt);
              return (
                <li key={s.key} className="shrink-0">
                  <a
                    href={`#s-${s.key}`}
                    aria-current={umPorVez && passo === s.key ? "step" : undefined}
                    onClick={(e) => { if (umPorVez) { e.preventDefault(); ir(s.key); } }}
                    className="flex min-h-10 items-center justify-between gap-2 rounded px-2 py-1.5 hover:bg-muted aria-[current=step]:bg-primary/10 aria-[current=step]:font-semibold"
                  >
                    <span>{s.title}</span>
                    <span className={cn("shrink-0 whitespace-nowrap text-xs tabular-nums", pr.done === pr.total ? "text-success" : "text-muted-foreground")}>
                      {pr.done === pr.total ? "Pronta" : `${pr.done} de ${pr.total}`}
                    </span>
                  </a>
                </li>
              );
            })}
            {!readOnly && (
              <li className="shrink-0">
                <a
                  href="#revisar"
                  aria-current={umPorVez && passo === "revisar" ? "step" : undefined}
                  onClick={(e) => { if (umPorVez) { e.preventDefault(); ir("revisar"); } }}
                  className="mt-2 flex min-h-10 items-center justify-center rounded-md border px-2 py-1.5 font-medium hover:bg-muted aria-[current=step]:border-primary aria-[current=step]:bg-primary/10"
                >
                  Revisar e enviar
                </a>
              </li>
            )}
          </ol>
          </div>
        </Card>
      </nav>

      <div className="min-w-0 space-y-8">
        <section id="integracao" aria-labelledby="h-integracao" hidden={umPorVez && passo !== "integracao"} className="scroll-mt-4 space-y-3">
          <h2 id="h-integracao" tabIndex={-1} className="text-lg font-semibold outline-none">Integração entre sistemas</h2>
          <Card className="space-y-3 p-4">
            <fieldset disabled={readOnly} className="space-y-3">
              <legend className="text-sm font-medium">
                O seu sistema vai se integrar aos sistemas internos da nossa empresa (troca de dados ou conexão direta)? Uso só pelo navegador, sem
                ligação com nossos sistemas, é &quot;não&quot;.
              </legend>
              <div className="flex flex-wrap gap-2">
                {Object.entries(props.integrationAnswers).map(([k, l]) => (
                  <label key={k} className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                    <input type="radio" name="integration_answer" value={k} checked={integ.answer === k} onChange={() => saveIntegration({ ...integ, answer: k })} className="size-4" />
                    {l}
                  </label>
                ))}
              </div>
              {integ.answer === "sim" && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Como (marque todos que se aplicam):</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(props.integrationScenarios).map(([k, l]) => (
                      <label key={k} className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={integ.scenarios.includes(k)}
                          onChange={(e) =>
                            saveIntegration({ ...integ, scenarios: e.target.checked ? [...integ.scenarios, k] : integ.scenarios.filter((x) => x !== k) })
                          }
                          className="mt-0.5 size-4"
                        />
                        {l}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {integError && <p className="text-xs text-destructive" role="alert">{integError}</p>}
            </fieldset>
          </Card>
          {navPasso}
        </section>

        {sections.map((s) => (
          <section key={s.key} id={`s-${s.key}`} aria-labelledby={`h-${s.key}`} hidden={umPorVez && passo !== s.key} className="scroll-mt-4 space-y-3">
            <h2 id={`h-${s.key}`} tabIndex={-1} className="text-lg font-semibold outline-none">{s.title}</h2>
            {s.key === "obrigatorios" && (
              <p className="text-sm text-muted-foreground">
                Sem estes itens a contratação não segue, salvo aprovação formal da empresa. Responda primeiro e anexe a evidência.
              </p>
            )}
            {s.positions.map((p) => cartao(p))}
            {navPasso}
          </section>
        ))}

        {!readOnly && (
          <section id="revisar" aria-labelledby="h-revisar" hidden={umPorVez && passo !== "revisar"} className="scroll-mt-4 space-y-4">
            <h2 id="h-revisar" tabIndex={-1} className="text-lg font-semibold outline-none">Revisar e enviar</h2>
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
              <div className="min-w-0 space-y-4">
                <Card className="p-4">
                  {pending.length > 0 ? (
                    <>
                      <h3 className="font-semibold">{pending.length === 1 ? "Falta" : "Faltam"} {plural(pending.length, "pergunta", "perguntas")}</h3>
                      <ul className="mt-2 divide-y">
                        {pending.map((x) => (
                          <li key={x.position} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <span>
                              <span className="block text-sm font-medium">Pergunta {x.position}, {x.section}</span>
                              <span className="block text-xs text-muted-foreground">{capitalize(x.missing.map((m) => MISSING_LABEL[m]).join("; "))}</span>
                            </span>
                            <a
                              href={`#q-${x.position}`}
                              onClick={(e) => {
                                const id = passoDaAncora(`q-${x.position}`, sections, lista);
                                if (id) { e.preventDefault(); ir(id, `q-${x.position}`); }
                              }}
                              className="inline-flex min-h-10 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted"
                            >
                              Completar<span className="sr-only"> a pergunta {x.position}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <Alert variant="info" role="status">
                      <CircleCheck aria-hidden="true" />
                      <span>Todas as perguntas estão respondidas, com arquivo e justificativa onde precisa.</span>
                    </Alert>
                  )}
                  {!integ.answer && <p className="mt-3 text-sm text-muted-foreground">A pergunta de integração entre sistemas ainda está em branco. Ela não bloqueia o envio, mas ajuda o analista.</p>}
                </Card>
                <Card className="p-4">
                  <h3 className="font-semibold">Enviar</h3>
                  <form action={vendorSubmitAssessment.bind(null, assessmentId)} className="mt-3 space-y-3">
                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" name="declaro" value="sim" checked={declared} onChange={(e) => setDeclared(e.target.checked)} className="mt-0.5 size-4" />
                      <span>
                        Eu, <strong>{props.contactName}</strong>, declaro que as respostas e os arquivos mostram os controles em vigor hoje.
                      </span>
                    </label>
                    <p className="text-sm text-muted-foreground">O envio fica registrado com seu nome, a data e a hora. Depois de enviar, só o analista pode reabrir.</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button type="submit" disabled={pending.length > 0 || !declared || saving || failed}>
                        Enviar respostas
                      </Button>
                      {pending.length > 0 ? (
                        <span className="text-xs text-muted-foreground">Libera quando {pending.length === 1 ? "a pergunta estiver completa" : `as ${pending.length} perguntas estiverem completas`}.</span>
                      ) : saving ? (
                        <span className="text-xs text-muted-foreground">Aguarde terminar de salvar…</span>
                      ) : failed ? (
                        <span className="text-xs text-destructive">Corrija o que não foi salvo antes de enviar.</span>
                      ) : !declared ? (
                        <span className="text-xs text-muted-foreground">Marque a declaração para enviar.</span>
                      ) : null}
                    </div>
                  </form>
                </Card>
              </div>
              <Card className="p-4">
                <h3 className="font-semibold">Resumo</h3>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${items.length ? (totalDone / items.length) * 100 : 0}%` }} />
                </div>
                <p className="mt-2 text-sm tabular-nums">{totalDone} de {items.length} prontas</p>
                <dl className="mt-3 divide-y text-sm">
                  {([
                    ["Sim", resumo.sim],
                    ["Parcial", resumo.parcial],
                    ["Não", resumo.nao],
                    ["Não se aplica", resumo.na],
                    ["Arquivos enviados", resumo.arquivos],
                  ] as const).map(([k, v]) => (
                    <div key={k} className="flex justify-between py-2">
                      <dt>{k}</dt>
                      <dd className="font-semibold tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
                <button type="button" onClick={() => setImprimindo(true)} className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-primary underline underline-offset-2 print:hidden">
                  <Printer className="size-4" aria-hidden="true" /> Imprimir ou salvar cópia em PDF
                </button>
              </Card>
            </div>
            {navPasso}
          </section>
        )}
      </div>
    </div>
  );
}
