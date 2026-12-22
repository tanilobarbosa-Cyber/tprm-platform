import { FlashMessage } from "@/components/vendors/flash";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { MANDATORY_EFFECT_HINT, MANDATORY_EFFECTS, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { deactivateMandatory, decideMandatory, declareNoMandatory, proposeMandatory } from "@/app/painel/biblioteca/actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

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

function scope(m: MandatoryRow): string {
  const parts: string[] = [];
  parts.push(m.solution_types?.length ? m.solution_types.map((s) => SOLUTION_TYPES[s as keyof typeof SOLUTION_TYPES] ?? s).join(", ") : "todos os tipos");
  parts.push(m.tiers?.length ? `Tier ${m.tiers.join(" e ")}` : "todos os tiers");
  if (m.personal_data_only) parts.push("só com dado pessoal");
  if (m.integration_only) parts.push("só com integração entre sistemas");
  return parts.join(" · ");
}

/** Section "Controles obrigatórios da empresa" in the library page (migration 031). */
export function MandatoryControls({
  rows,
  gaps,
  role,
  userId,
  noneAt,
  noneNote,
  controlCodes,
  flash,
}: {
  rows: MandatoryRow[];
  gaps: MandatoryGap[];
  role: string | null;
  userId: string;
  noneAt: string | null;
  noneNote: string | null;
  controlCodes: { code: string; title: string }[];
  flash?: { ok?: string };
}) {
  const live = rows.filter((r) => r.status === "aprovado");
  const pending = rows.filter((r) => r.status === "proposto");
  const canPropose = role === "analyst" || role === "ciso";
  const canDecide = role === "ciso" || role === "committee";

  return (
    <Card id="obrigatorios" className="space-y-4 p-5">
      <div>
        <h2 className="font-semibold">Controles obrigatórios da empresa</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Requisitos mínimos que a empresa exige de todo fornecedor de um certo tipo, independentemente da nota (por exemplo SSO com o
          IdP corporativo, MFA, segregação de perfis, dados no Brasil). Cada um é uma marca num controle desta biblioteca e herda
          pergunta, evidência e mapeamentos. Vão para o topo do questionário. Quem propõe não aprova; aprova CISO ou comitê.
        </p>
      </div>

      {flash && <FlashMessage ok={flash.ok} />}

      {live.length === 0 && (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          {noneAt
            ? `Decisão registrada em ${fmt(noneAt)}: sem controles obrigatórios por enquanto. ${noneNote ?? ""}`
            : "Nenhum controle obrigatório aprovado e nenhuma decisão registrada. Ter nenhum é válido, mas precisa ser uma decisão."}
        </p>
      )}

      {rows.length > 0 && (
        <div className="rola-x relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3">Controle</th>
                <th className="py-2 pr-3">Efeito</th>
                <th className="py-2 pr-3">Quando se aplica</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Ação</th>
              </tr>
            </thead>
            <tbody>
              {[...pending, ...live, ...rows.filter((r) => r.status === "recusado" || r.status === "inativo")].map((m) => (
                <tr key={m.id} className="border-b align-top last:border-0">
                  <td className="py-2 pr-3">
                    <span className="font-mono text-xs">{m.controls?.code}</span> {m.controls?.title}
                    <p className="text-xs text-muted-foreground">{m.rationale}</p>
                  </td>
                  <td className="py-2 pr-3">{MANDATORY_EFFECTS[m.effect]}</td>
                  <td className="py-2 pr-3 text-xs">{scope(m)}</td>
                  <td className="py-2 pr-3">
                    <Badge variant={m.status === "aprovado" ? "default" : "outline"}>{m.status}</Badge>
                    <p className="text-xs text-muted-foreground">
                      proposto {fmt(m.proposed_at)}
                      {m.decided_at ? ` · decidido ${fmt(m.decided_at)}` : ""}
                    </p>
                  </td>
                  <td className="py-2">
                    {m.status === "proposto" && canDecide && m.proposed_by !== userId && (
                      <form className="flex flex-wrap items-center gap-2">
                        <Input name="note" required minLength={10} maxLength={1000} placeholder="Justificativa" className="h-8 w-48" />
                        <Button type="submit" size="sm" formAction={decideMandatory.bind(null, m.id, true)}>Aprovar</Button>
                        <Button type="submit" size="sm" variant="outline" formAction={decideMandatory.bind(null, m.id, false)}>Recusar</Button>
                      </form>
                    )}
                    {m.status === "proposto" && m.proposed_by === userId && <span className="text-xs text-muted-foreground">aguarda outra pessoa</span>}
                    {m.status === "aprovado" && canDecide && m.proposed_by !== userId && (
                      <ActionForm action={deactivateMandatory.bind(null, m.id)} className="flex flex-wrap items-center gap-2">
                        <Input name="note" required minLength={10} maxLength={1000} placeholder="Motivo" className="h-8 w-40" />
                        <Button type="submit" size="sm" variant="outline">Retirar</Button>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {gaps.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950">
          <p className="font-medium">Lacunas: fornecedores aprovados antes de um controle obrigatório novo</p>
          <p className="text-xs text-muted-foreground">Nada é reprovado automaticamente. O controle entra na próxima reavaliação do fornecedor. Se o fornecedor for crítico, o prazo é de até 90 dias.</p>
          <ul className="mt-2 list-disc pl-5">
            {gaps.map((g) => (
              <li key={`${g.vendor_id}-${g.control_code}`}>
                <a href={`/painel/fornecedores/${g.vendor_id}`} className="text-primary underline underline-offset-2">{g.vendor_name}</a>
                {g.is_critical
                  ? <>: {g.control_code}, fornecedor crítico, prazo {fmt(g.due_date)} (até 90 dias)</>
                  : <>: {g.control_code}, entra na próxima reavaliação{g.due_date ? `, em ${fmt(g.due_date)}` : " (sem data marcada)"}</>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {canPropose && (
          <ActionForm action={proposeMandatory} className="space-y-3 rounded-md border p-4">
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
                  <label key={k} className="flex items-center gap-2 text-xs">
                    <input type="checkbox" name="solution_types" value={k} className="size-4" /> {l}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="flex flex-wrap gap-4">
              <legend className="text-sm font-medium">Tiers (nenhum marcado = todos)</legend>
              {[1, 2, 3].map((t) => (
                <label key={t} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" name="tiers" value={t} className="size-4" /> Tier {t}
                </label>
              ))}
            </fieldset>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="personal_data_only" className="size-4" /> Só quando o fornecedor trata dado pessoal
            </label>
            <label className="flex items-center gap-2 text-xs">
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
          <ActionForm action={declareNoMandatory} className="space-y-3 rounded-md border p-4">
            <h3 className="text-sm font-semibold">Registrar que a empresa não exige controles obrigatórios</h3>
            <p className="text-xs text-muted-foreground">Fica na trilha de auditoria. Aprovar um controle depois desfaz esta decisão.</p>
            <Input name="note" required minLength={10} maxLength={1000} placeholder="Motivo da decisão" />
            <Button type="submit" size="sm" variant="outline">Registrar decisão</Button>
          </ActionForm>
        )}
      </div>
    </Card>
  );
}
