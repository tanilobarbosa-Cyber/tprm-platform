"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DOMAIN } from "@/lib/vendors/labels";
import {
  EDITABLE_GRADES,
  EDITABLE_VERDICTS,
  applyChanges,
  changesFromForm,
  modelDiff,
  proposalProblems,
  type ModelConfig,
} from "@/lib/vendors/model-proposal";
import { proposeModel } from "@/app/painel/modelo-scorecard/actions";
import { cn } from "@/lib/utils";

const VERDICT_SHORT: Record<string, string> = { aprovado: "Aprovado", condicional_b: "Condicional B", condicional_a: "Condicional A" };

/**
 * D1 2.4: formulário do CISO para propor versão nova do modelo (migração 067).
 * Mostra a soma dos pesos, os problemas e o que muda antes do envio. O banco confere tudo de novo;
 * a proposta só vale depois que o comitê aprova.
 */
export function ModelProposalForm({ current }: { current: ModelConfig }) {
  const init = () => {
    const v: Record<string, string> = {};
    for (const [k, d] of Object.entries(current.domains)) v[`w_${k}`] = String(d.weight);
    for (const g of EDITABLE_GRADES) v[`g_${g}`] = String(current.grades[g]);
    for (const x of EDITABLE_VERDICTS) v[`v_${x}`] = String(current.verdicts[x]?.min_score ?? "");
    return v;
  };
  const [vals, setVals] = useState<Record<string, string>>(init);
  const changes = useMemo(() => changesFromForm(current, (n) => vals[n] ?? null), [current, vals]);
  const next = useMemo(() => applyChanges(current, changes), [current, changes]);
  const problems = proposalProblems(next);
  const diff = modelDiff(current, next);
  const sum = Object.values(next.domains).reduce((s, d) => s + d.weight, 0);
  const set = (n: string) => (e: React.ChangeEvent<HTMLInputElement>) => setVals((o) => ({ ...o, [n]: e.target.value }));
  const domainIds = Object.keys(current.domains).sort((a, b) => (DOMAIN[a] ?? a).localeCompare(DOMAIN[b] ?? b, "pt-BR"));

  return (
    <form action={proposeModel} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-medium">Peso por domínio (0 a 50, soma 100)</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {domainIds.map((k) => {
            const changed = Number(vals[`w_${k}`]) !== current.domains[k].weight;
            return (
              <label key={k} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {DOMAIN[k] ?? k}
                  {current.domains[k].critical && <span className="ml-1 text-xs text-muted-foreground">(crítico)</span>}
                </span>
                <Input
                  type="number" name={`w_${k}`} min={0} max={50} step={1} required inputMode="numeric"
                  value={vals[`w_${k}`]} onChange={set(`w_${k}`)}
                  className={cn("h-8 w-20 text-right tabular-nums", changed && "border-primary")}
                  aria-label={`Peso de ${DOMAIN[k] ?? k}, hoje ${current.domains[k].weight}`}
                />
              </label>
            );
          })}
        </div>
        <p className={cn("mt-2 text-sm tabular-nums", sum === 100 ? "text-success" : "text-destructive")} aria-live="polite">
          Soma: {sum} de 100
        </p>
      </fieldset>

      <div className="grid gap-4 md:grid-cols-2">
        <fieldset>
          <legend className="text-sm font-medium">Nota mínima de cada conceito</legend>
          <div className="mt-2 space-y-2">
            {EDITABLE_GRADES.map((g) => (
              <label key={g} className="flex items-center justify-between gap-2 text-sm">
                <span>Conceito {g}</span>
                <Input type="number" name={`g_${g}`} min={1} max={100} step={1} required value={vals[`g_${g}`]} onChange={set(`g_${g}`)} className="h-8 w-20 text-right tabular-nums" />
              </label>
            ))}
            <p className="text-xs text-muted-foreground">Conceito E começa em 0 (fixo). A, B e C começam na mesma nota de aprovado, condicional B e condicional A (régua única).</p>
            <Button
              type="button" variant="outline" size="sm"
              onClick={() => setVals((o) => ({ ...o, g_A: o.v_aprovado, g_B: o.v_condicional_b, g_C: o.v_condicional_a }))}
            >
              Alinhar A, B e C aos vereditos
            </Button>
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-medium">Nota mínima de cada veredito sugerido</legend>
          <div className="mt-2 space-y-2">
            {EDITABLE_VERDICTS.map((v) => (
              <label key={v} className="flex items-center justify-between gap-2 text-sm">
                <span>{VERDICT_SHORT[v]}</span>
                <Input type="number" name={`v_${v}`} min={1} max={100} step={1} required value={vals[`v_${v}`]} onChange={set(`v_${v}`)} className="h-8 w-20 text-right tabular-nums" />
              </label>
            ))}
            <p className="text-xs text-muted-foreground">Vetado começa em 0 (fixo). Bloqueios e parâmetros não mudam nesta proposta.</p>
          </div>
        </fieldset>
      </div>

      <div className="space-y-1">
        <label htmlFor="reason" className="text-sm font-medium">Motivo da mudança</label>
        <textarea
          id="reason" name="reason" required minLength={20} maxLength={1000} rows={3}
          placeholder="Por que mudar, com base em quê (análise, incidente, norma). Vai para o comitê e para o histórico da versão."
          className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
        />
      </div>

      {diff.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Muda {diff.length} valor(es):{" "}
          {diff.map((r) => `${r.section === "domains" ? DOMAIN[r.key] ?? r.key : r.section === "grades" ? `conceito ${r.key}` : VERDICT_SHORT[r.key]} ${r.from} → ${r.to}`).join("; ")}.
        </p>
      )}
      {problems.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-destructive" role="alert">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <Button type="submit" disabled={problems.length > 0 || diff.length === 0}>Enviar proposta ao comitê</Button>
    </form>
  );
}
