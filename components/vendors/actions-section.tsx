import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { addAction, moveAction } from "@/app/painel/fornecedores/findings-actions";
import { ACTION_PARTY, ACTION_STATUS } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";

export type RemediationAction = {
  id: string;
  finding_id: string | null;
  risk_id: string | null;
  title: string;
  owner_party: keyof typeof ACTION_PARTY;
  owner_id: string | null;
  due_date: string;
  status: keyof typeof ACTION_STATUS;
  evidence_note: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  validation_note: string | null;
  validated_by: string | null;
  validated_at: string | null;
};

type Ref = { id: string; label: string };
type Member = { user_id: string; display_name: string; is_active: boolean };

const fmt = (d: string | null) => (d ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("pt-BR") : "–");
const DONE = ["concluida", "cancelada"];

/** Action plan: owner, due date within the finding SLA, evidence, validation by someone else (rules in migration 009). */
export function ActionsSection({
  vendorId,
  actions,
  findings,
  risks,
  members,
  userId,
  isStaff,
  today,
}: {
  vendorId: string;
  actions: RemediationAction[];
  findings: Ref[];
  risks: Ref[];
  members: Member[];
  userId: string;
  isStaff: boolean;
  today: string;
}) {
  const name = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name ?? null;
  const sorted = [...actions].sort(
    (a, b) => Number(DONE.includes(a.status)) - Number(DONE.includes(b.status)) || a.due_date.localeCompare(b.due_date),
  );
  const waiting = actions.filter((a) => a.status === "aguardando_validacao").length;
  const late = actions.filter((a) => !DONE.includes(a.status) && a.due_date < today).length;

  return (
    <section id="plano" aria-labelledby="plano-title" className="scroll-mt-6">
      <Card className="overflow-x-auto p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="plano-title" className="font-semibold">Plano de ação</h2>
          <p className="text-sm text-muted-foreground">
            {waiting} aguardando validação
            {late > 0 && <span className="font-medium text-destructive"> · {late} vencidas</span>}
          </p>
        </div>
        <p className="mb-3 text-sm text-muted-foreground">
          O prazo da ação não passa do SLA do achado. Quem envia a evidência ou é dono da ação não valida; o achado só encerra
          com ação validada por outra pessoa.
        </p>
        <table className="w-full text-sm">
          <caption className="sr-only">Ações do plano</caption>
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-2 font-medium">Ação</th>
              <th scope="col" className="py-2 pr-2 font-medium">Responsável</th>
              <th scope="col" className="py-2 pr-2 font-medium">Prazo</th>
              <th scope="col" className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((a) => {
              const closed = DONE.includes(a.status);
              const isLate = !closed && a.due_date < today;
              const target = findings.find((f) => f.id === a.finding_id)?.label ?? risks.find((r) => r.id === a.risk_id)?.label;
              const canWork = !closed && (isStaff || a.owner_id === userId);
              const canValidate = a.status === "aguardando_validacao" && isStaff && userId !== a.submitted_by && userId !== a.owner_id;
              const canReturn = a.status === "aguardando_validacao" && isStaff && userId !== a.submitted_by;
              return (
                <tr key={a.id} className={cn("border-b align-top last:border-0", closed && "opacity-60")}>
                  <td className="max-w-md py-2.5 pr-2">
                    <span className="font-medium">{a.title}</span>
                    {target && <span className="block text-xs text-muted-foreground">{target}</span>}
                    {a.evidence_note && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Evidência ({name(a.submitted_by) ?? "–"}, {fmt(a.submitted_at)}): {a.evidence_note}
                      </p>
                    )}
                    {a.validation_note && <p className="mt-1 text-xs text-muted-foreground">Parecer: {a.validation_note}</p>}
                    {a.validated_by && (
                      <p className="mt-1 text-xs text-muted-foreground">Validada por {name(a.validated_by) ?? "–"} em {fmt(a.validated_at)}</p>
                    )}
                  </td>
                  <td className="py-2.5 pr-2">
                    {ACTION_PARTY[a.owner_party]}
                    {a.owner_id && <span className="block text-xs text-muted-foreground">{name(a.owner_id) ?? "–"}</span>}
                  </td>
                  <td className={cn("whitespace-nowrap py-2.5 pr-2 tabular-nums", isLate && "font-medium text-destructive")}>
                    {fmt(a.due_date)}
                    {isLate && <span className="block text-xs">vencida</span>}
                  </td>
                  <td className="py-2.5">
                    <Badge variant={a.status === "concluida" ? "success" : a.status === "aguardando_validacao" ? "warning" : "outline"}>
                      {ACTION_STATUS[a.status]}
                    </Badge>
                    <div className="mt-1 space-y-1 text-xs">
                      {canWork && a.status === "aberta" && (
                        <form action={moveAction.bind(null, vendorId, a.id)}>
                          <input type="hidden" name="status" value="em_andamento" />
                          <Button type="submit" size="sm" variant="outline">Iniciar</Button>
                        </form>
                      )}
                      {canWork && (a.status === "aberta" || a.status === "em_andamento") && (
                        <details>
                          <summary className="cursor-pointer text-primary">Enviar evidência</summary>
                          <form action={moveAction.bind(null, vendorId, a.id)} className="mt-1 w-56 space-y-1">
                            <input type="hidden" name="status" value="aguardando_validacao" />
                            <Input name="evidence_note" required minLength={10} maxLength={2000} placeholder="O que prova a correção" aria-label="Evidência" className="h-8 text-xs" />
                            <Button type="submit" size="sm" variant="outline">Enviar para validação</Button>
                          </form>
                        </details>
                      )}
                      {canValidate && (
                        <form action={moveAction.bind(null, vendorId, a.id)}>
                          <input type="hidden" name="status" value="concluida" />
                          <Button type="submit" size="sm">Validar</Button>
                        </form>
                      )}
                      {canReturn && (
                        <details>
                          <summary className="cursor-pointer text-primary">Devolver</summary>
                          <form action={moveAction.bind(null, vendorId, a.id)} className="mt-1 w-56 space-y-1">
                            <input type="hidden" name="status" value="em_andamento" />
                            <Input name="validation_note" required minLength={10} maxLength={1000} placeholder="Motivo da devolução" aria-label="Motivo da devolução" className="h-8 text-xs" />
                            <Button type="submit" size="sm" variant="outline">Devolver</Button>
                          </form>
                        </details>
                      )}
                      {a.status === "aguardando_validacao" && isStaff && !canValidate && (
                        <span className="block text-muted-foreground">Outra pessoa valida (segregação).</span>
                      )}
                      {isStaff && !closed && (
                        <details>
                          <summary className="cursor-pointer text-muted-foreground">Cancelar</summary>
                          <form action={moveAction.bind(null, vendorId, a.id)} className="mt-1 w-56 space-y-1">
                            <input type="hidden" name="status" value="cancelada" />
                            <Input name="validation_note" required minLength={10} maxLength={1000} placeholder="Motivo do cancelamento" aria-label="Motivo do cancelamento" className="h-8 text-xs" />
                            <Button type="submit" size="sm" variant="outline">Cancelar ação</Button>
                          </form>
                        </details>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-muted-foreground">Nenhuma ação. Crie uma para cada achado ou risco a tratar.</td>
              </tr>
            )}
          </tbody>
        </table>

        {isStaff && (findings.length > 0 || risks.length > 0) && (
          <form action={addAction.bind(null, vendorId)} className="mt-5 grid gap-3 border-t pt-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1 lg:col-span-2">
              <Label htmlFor="act-title" className="text-xs">Nova ação</Label>
              <Input id="act-title" name="title" required minLength={3} maxLength={200} placeholder="Ex.: ativar MFA para administradores" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="act-target" className="text-xs">Para</Label>
              <Select id="act-target" name="target" required defaultValue="">
                <option value="" disabled>Escolha</option>
                {findings.length > 0 && (
                  <optgroup label="Achados">
                    {findings.map((f) => (
                      <option key={f.id} value={`f:${f.id}`}>{f.label.slice(0, 60)}</option>
                    ))}
                  </optgroup>
                )}
                {risks.length > 0 && (
                  <optgroup label="Riscos">
                    {risks.map((r) => (
                      <option key={r.id} value={`r:${r.id}`}>{r.label.slice(0, 60)}</option>
                    ))}
                  </optgroup>
                )}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="act-party" className="text-xs">Responsável</Label>
              <Select id="act-party" name="owner_party" defaultValue="fornecedor">
                <option value="fornecedor">Fornecedor</option>
                <option value="interno">Interno</option>
              </Select>
              <label htmlFor="act-owner" className="sr-only">Pessoa interna</label>
              <Select id="act-owner" name="owner_id" defaultValue="">
                <option value="">Pessoa interna (se interno)</option>
                {members.filter((m) => m.is_active).map((m) => (
                  <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="act-due" className="text-xs">Prazo (vazio = SLA)</Label>
              <Input id="act-due" name="due_date" type="date" />
              <Button type="submit" variant="outline" className="w-full">Criar ação</Button>
            </div>
          </form>
        )}
      </Card>
    </section>
  );
}
