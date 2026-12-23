import { FlashMessage } from "@/components/vendors/flash";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { MANDATORY_EFFECT_HINT, MANDATORY_EFFECTS, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { deactivateMandatory, decideMandatory, declareNoMandatory, proposeMandatory } from "@/app/painel/biblioteca/actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { PrazosLista, type Sla } from "@/components/library/prazos";
import { EFEITO_SIMPLES, SITUACAO_OBRIGATORIO, valePara } from "@/lib/biblioteca/lista";

export type MandatoryRow = {
  id: string;
  effect: keyof typeof MANDATORY_EFFECTS;
  rationale: string;
  status: "proposto" | "aprovado" | "recusado" | "inativo";
  solution_types: string[] | null;
  tiers: number[] | null;
  personal_data_only: boolean;
  integration_only: boolean;
  proposed_by: string;
  proposed_at: string;
  decided_at: string | null;
  decision_note: string | null;
  controls: { code: string; title: string } | null;
};

export type MandatoryGap = { vendor_id: string; vendor_name: string; is_critical: boolean; control_code: string; effect: string; due_date: string | null };

const fmt = (d: string | null) => (d ? dia(d) : "–");


/** Section "Controles obrigatórios da empresa" in the library page (migration 031). */
export function MandatoryControls({
  rows,
  gaps,
  role,
  userId,
  noneAt,
  noneNote,
  controlCodes,
  sla,
  flash,
}: {
  rows: MandatoryRow[];
  gaps: MandatoryGap[];
  role: string | null;
  userId: string;
  noneAt: string | null;
  noneNote: string | null;
  controlCodes: { code: string; title: string }[];
  sla: Sla;
  flash?: { ok?: string };
}) {
  const live = rows.filter((r) => r.status === "aprovado");
  const pending = rows.filter((r) => r.status === "proposto");
  const canPropose = role === "analyst" || role === "ciso";
  const canDecide = role === "ciso" || role === "committee";

  const ordem = [...pending, ...live, ...rows.filter((r) => r.status === "recusado" || r.status === "inativo")];
  const temAcao = (m: MandatoryRow) =>
    (m.status === "proposto" && (canDecide || m.proposed_by === userId)) || (m.status === "aprovado" && canDecide && m.proposed_by !== userId);

  return (
    <div id="obrigatorios" className="space-y-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        O mínimo que todo fornecedor de um certo tipo precisa cumprir, seja qual for a nota (por exemplo login pela conta da empresa, MFA,
        dados no Brasil). Cada obrigatório é um controle desta biblioteca e vai para o topo do questionário. Quem propõe não aprova:
        aprova o CISO ou o comitê.
      </p>

      {flash && <FlashMessage ok={flash.ok} />}

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_18rem]">
        <Card className="p-5">
          {live.length === 0 && (
            <p className="mb-3 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              {noneAt
                ? `Decisão registrada em ${fmt(noneAt)}: sem controles obrigatórios por enquanto. ${noneNote ?? ""}`
                : "Nenhum controle obrigatório em vigor e nenhuma decisão registrada. Não ter nenhum é válido, mas precisa ser uma decisão."}
            </p>
          )}
          {rows.length > 0 && (
            <div className="rola-x relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Controles obrigatórios da empresa</caption>
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Controle</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Se não cumprir</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Vale para</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Situação</th>
                    {ordem.some(temAcao) && <th scope="col" className="py-2 font-medium"><span className="sr-only">Ação</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {ordem.map((m) => (
                    <tr key={m.id} className="border-b align-top last:border-0">
                      <td className="py-3 pr-3">
                        <p className="font-medium">{m.controls?.title}</p>
                        <p className="font-mono text-xs text-muted-foreground">{m.controls?.code}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{m.rationale}</p>
                      </td>
                      <td className="py-3 pr-3">{EFEITO_SIMPLES[m.effect] ?? MANDATORY_EFFECTS[m.effect]}</td>
                      <td className="py-3 pr-3">{valePara(m, SOLUTION_TYPES)}</td>
                      <td className="py-3 pr-3">
                        <p className={m.status === "proposto" ? "font-semibold" : undefined}>{SITUACAO_OBRIGATORIO[m.status] ?? m.status}</p>
                        <p className="text-xs text-muted-foreground">
                          proposto em {fmt(m.proposed_at)}
                          {m.decided_at ? `, decidido em ${fmt(m.decided_at)}` : ""}
                        </p>
                      </td>
                      {ordem.some(temAcao) && (
                        <td className="py-3">
                          {m.status === "proposto" && canDecide && m.proposed_by !== userId && (
                            <form className="flex flex-wrap items-center gap-2">
                              <Input name="note" required minLength={10} maxLength={1000} placeholder="Justificativa" aria-label={`Justificativa para ${m.controls?.code}`} className="h-8 w-44" />
                              <Button type="submit" size="sm" formAction={decideMandatory.bind(null, m.id, true)}>Aprovar</Button>
                              <Button type="submit" size="sm" variant="outline" formAction={decideMandatory.bind(null, m.id, false)}>Recusar</Button>
                            </form>
                          )}
                          {m.status === "proposto" && m.proposed_by === userId && <span className="text-xs text-muted-foreground">Você propôs: outra pessoa decide</span>}
                          {m.status === "aprovado" && canDecide && m.proposed_by !== userId && (
                            <ActionForm action={deactivateMandatory.bind(null, m.id)} className="flex flex-wrap items-center gap-2">
                              <Input name="note" required minLength={10} maxLength={1000} placeholder="Motivo" aria-label={`Motivo para retirar ${m.controls?.code}`} className="h-8 w-40" />
                              <Button type="submit" size="sm" variant="outline">Retirar</Button>
                            </ActionForm>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-semibold">Com pendência</h2>
            {gaps.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nenhum fornecedor aprovado antes de um obrigatório novo.</p>
            ) : (
              <ul className="mt-2 space-y-3">
                {gaps.map((g) => (
                  <li key={`${g.vendor_id}-${g.control_code}`} className="text-sm">
                    <p className="font-medium">{g.vendor_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {g.control_code}.{" "}
                      {g.is_critical
                        ? `Fornecedor crítico: prazo até ${fmt(g.due_date)} (no máximo 90 dias).`
                        : `Entra na próxima reavaliação${g.due_date ? `, em ${fmt(g.due_date)}` : " (sem data marcada)"}.`}
                    </p>
                    <a href={`/painel/fornecedores/${g.vendor_id}`} className="text-sm font-medium text-primary underline underline-offset-2">
                      Abrir fornecedor<span className="sr-only"> {g.vendor_name}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">Ninguém é reprovado sozinho por um obrigatório novo.</p>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Prazos de correção</h2>
            <PrazosLista sla={sla} />
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {canPropose && (
          <ActionForm action={proposeMandatory} id="propor" className="scroll-mt-20 space-y-3 rounded-md border bg-card p-4">
            <h3 className="text-sm font-semibold">Propor controle obrigatório</h3>
            <div className="space-y-1">
              <Label htmlFor="control_code">Controle da biblioteca</Label>
              <Select id="control_code" name="control_code" required defaultValue="">
                <option value="" disabled>Selecione</option>
                {controlCodes.map((c) => (
                  <option key={c.code} value={c.code}>{c.code} · {c.title}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="effect">Efeito</Label>
              <Select id="effect" name="effect" required defaultValue="exige_aceite">
                {Object.entries(MANDATORY_EFFECTS).map(([k, l]) => (
                  <option key={k} value={k}>{l}: {MANDATORY_EFFECT_HINT[k as keyof typeof MANDATORY_EFFECT_HINT]}</option>
                ))}
              </Select>
            </div>
            <fieldset className="space-y-1">
              <legend className="text-sm font-medium">Tipos de solução (nenhum marcado = todos)</legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
                  <label key={k} className="flex min-h-7 items-center gap-2 text-xs">
                    <input type="checkbox" name="solution_types" value={k} className="size-4" /> {l}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-wrap gap-4">
              <legend className="text-sm font-medium">Tiers (nenhum marcado = todos)</legend>
              {[1, 2, 3].map((t) => (
                <label key={t} className="flex min-h-7 items-center gap-2 text-xs">
                  <input type="checkbox" name="tiers" value={t} className="size-4" /> Tier {t}
                </label>
              ))}
            </fieldset>
            <label className="flex min-h-7 items-center gap-2 text-xs">
              <input type="checkbox" name="personal_data_only" className="size-4" /> Só quando o fornecedor trata dado pessoal
            </label>
            <label className="flex min-h-7 items-center gap-2 text-xs">
              <input type="checkbox" name="integration_only" className="size-4" /> Só quando há integração entre sistemas
            </label>
            <div className="space-y-1">
              <Label htmlFor="rationale">Por que a empresa exige (aparece para o fornecedor)</Label>
              <Input id="rationale" name="rationale" required minLength={10} maxLength={500} placeholder="Ex.: login único pelo IdP corporativo para revogar acesso no desligamento" />
            </div>
            <Button type="submit" size="sm">Propor</Button>
          </ActionForm>
        )}
        {canDecide && live.length === 0 && !noneAt && (
          <ActionForm action={declareNoMandatory} className="space-y-3 rounded-md border bg-card p-4">
            <h3 className="text-sm font-semibold">Registrar que a empresa não exige controles obrigatórios</h3>
            <p className="text-xs text-muted-foreground">Fica na trilha de auditoria. Aprovar um controle depois desfaz esta decisão.</p>
            <Input name="note" required minLength={10} maxLength={1000} placeholder="Motivo da decisão" />
            <Button type="submit" size="sm" variant="outline">Registrar decisão</Button>
          </ActionForm>
        )}
      </div>
    </div>
  );
}
