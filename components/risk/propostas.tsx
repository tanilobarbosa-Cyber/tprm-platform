import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { decideProposal, proposeAction, proposeActionDue, withdrawProposal } from "@/app/painel/fornecedores/findings-actions";
import { dia } from "@/lib/datas";

export type ActionProposal = {
  id: string;
  kind: "acao" | "prazo";
  risk_id: string | null;
  action_id: string | null;
  title: string;
  due_date: string;
  reason: string;
  status: "pendente" | "aprovada" | "recusada" | "retirada";
  proposed_by: string;
  proposed_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
};
export const PROPOSAL_COLUMNS = "id, kind, risk_id, action_id, title, due_date, reason, status, proposed_by, proposed_at, decided_by, decided_at, decision_note";

const STATUS = { pendente: "Espera o analista", aprovada: "Aprovada", recusada: "Recusada", retirada: "Retirada" } as const;
const VARIANTE = { pendente: "warning", aprovada: "success", recusada: "outline", retirada: "outline" } as const;

/** Para onde voltar depois de decidir: a ficha do risco ou o plano do fornecedor. */
export type Volta = { vendorId: string | null; riskId: string | null; anchor: "propostas" | "plano" };

/** 107 (R15): uma proposta do dono, com aprovar e recusar (analista) ou retirar (quem propôs). O banco confere os papéis. */
export function PropostaItem({ p, volta, nome, userId, canDecide }: { p: ActionProposal; volta: Volta; nome: (uid: string | null) => string | null; userId: string; canDecide: boolean }) {
  const pendente = p.status === "pendente";
  return (
    <div id={`proposta-${p.id}`} className="scroll-mt-6 space-y-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-medium">{p.kind === "acao" ? p.title : `Prazo novo: ${dia(p.due_date)}`}</p>
          <p className="text-xs text-muted-foreground">
            {p.kind === "acao" && `Prazo ${dia(p.due_date)}. `}Proposta de {nome(p.proposed_by) ?? "pessoa sem nome"} em {dia(p.proposed_at)}.
          </p>
        </div>
        <Badge variant={VARIANTE[p.status]}>{STATUS[p.status]}</Badge>
      </div>
      <p className="break-words">Motivo: {p.reason}</p>
      {p.decided_at && p.status !== "retirada" && (
        <p className="break-words text-xs text-muted-foreground">
          {STATUS[p.status]} por {nome(p.decided_by) ?? "pessoa sem nome"} em {dia(p.decided_at)}.{p.decision_note ? ` ${p.decision_note}` : ""}
        </p>
      )}
      {pendente && canDecide && p.proposed_by !== userId && (
        <ActionForm action={decideProposal.bind(null, volta, p.id)} className="space-y-2 border-t pt-2">
          <Label htmlFor={`pd-${p.id}`}>Motivo da decisão</Label>
          <Textarea id={`pd-${p.id}`} name="note" maxLength={1000} rows={2} aria-describedby={`pd-${p.id}-dica`} />
          <p id={`pd-${p.id}-dica`} className="text-xs text-muted-foreground">Obrigatório para recusar. Vai para quem propôs e para a trilha.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="decision" value="aprovar" size="sm">Aprovar</Button>
            <Button type="submit" name="decision" value="recusar" size="sm" variant="outline">Recusar</Button>
          </div>
        </ActionForm>
      )}
      {pendente && p.proposed_by === userId && (
        <ActionForm action={withdrawProposal.bind(null, volta, p.id)}>
          <Button type="submit" size="sm" variant="outline">Retirar proposta</Button>
        </ActionForm>
      )}
    </div>
  );
}

/** Pedido de outro prazo, dentro da ação. Só para o responsável por ela. */
export function PedirPrazo({ volta, actionId, hoje }: { volta: Volta; actionId: string; hoje: string }) {
  return (
    <details>
      <summary className="cursor-pointer text-primary">Propor outro prazo</summary>
      <ActionForm action={proposeActionDue.bind(null, volta, actionId)} className="mt-2 max-w-md space-y-2 text-sm">
        <div className="space-y-1">
          <Label htmlFor={`pp-${actionId}`}>Prazo novo</Label>
          <Input id={`pp-${actionId}`} name="due_date" type="date" required min={hoje} />
        </div>
        <div className="space-y-1">
          <Label htmlFor={`pm-${actionId}`}>Por que precisa mudar</Label>
          <Textarea id={`pm-${actionId}`} name="reason" required minLength={10} maxLength={1000} rows={2} />
        </div>
        <p className="text-xs text-muted-foreground">O prazo atual continua valendo até o analista aprovar.</p>
        <Button type="submit" size="sm">Enviar proposta</Button>
      </ActionForm>
    </details>
  );
}

/** Quadro da ficha do risco: ações que o dono propôs e o formulário para propor outra. */
export function PropostasDoRisco({
  riskId,
  propostas,
  nome,
  userId,
  canDecide,
  canPropose,
  hoje,
}: {
  riskId: string;
  propostas: ActionProposal[];
  nome: (uid: string | null) => string | null;
  userId: string;
  canDecide: boolean;
  canPropose: boolean;
  hoje: string;
}) {
  const volta: Volta = { vendorId: null, riskId, anchor: "propostas" };
  const ordenadas = [...propostas].sort((a, b) => Number(b.status === "pendente") - Number(a.status === "pendente") || b.proposed_at.localeCompare(a.proposed_at));
  if (!canPropose && ordenadas.length === 0) return null;
  return (
    <Card id="propostas" className="scroll-mt-6 space-y-3 p-5">
      <h2 className="text-lg font-semibold">Propostas do dono do risco</h2>
      <p className="text-sm text-muted-foreground">
        {canPropose
          ? "Você é o dono deste risco. Diga o que pretende fazer e até quando: a ação entra no plano quando o analista aprovar."
          : "O dono diz o que pretende fazer e até quando. A ação só entra no plano quando o analista aprova."}
      </p>
      {ordenadas.map((p) => (
        <PropostaItem key={p.id} p={p} volta={volta} nome={nome} userId={userId} canDecide={canDecide} />
      ))}
      {canPropose && (
        <ActionForm action={proposeAction.bind(null, riskId)} className="grid gap-3 rounded-md border border-dashed p-3 sm:grid-cols-3">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="prop-title">Ação que você propõe</Label>
            <Input id="prop-title" name="title" required minLength={3} maxLength={200} placeholder="Ex.: ativar MFA nas contas de administrador" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="prop-due">Prazo</Label>
            <Input id="prop-due" name="due_date" type="date" required min={hoje} />
          </div>
          <div className="space-y-1 sm:col-span-3">
            <Label htmlFor="prop-reason">Por que esta ação resolve</Label>
            <Textarea id="prop-reason" name="reason" required minLength={10} maxLength={1000} rows={2} />
          </div>
          <div className="sm:col-span-3">
            <Button type="submit">Enviar proposta</Button>
          </div>
        </ActionForm>
      )}
    </Card>
  );
}
