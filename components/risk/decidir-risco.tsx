import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/action-form";
import { APPROVAL_LEVEL, LEVEL_LABEL, RISK_CATEGORIES, riskLevel } from "@/lib/vendors/labels";
import { diaHora } from "@/lib/datas";
import { cn } from "@/lib/utils";
import { assinarEncerramento, cancelarEncerramento, decidirQueda } from "@/app/painel/riscos/[id]/actions";

export type PedidoQueda = {
  id: string;
  likelihood: number;
  impact: number;
  res_likelihood: number;
  res_impact: number;
  category: string;
  before_inherent: number;
  before_residual: number;
  note: string;
  requested_by: string;
  requested_at: string;
};
export type PedidoEncerramento = {
  id: string;
  reason: string;
  evidence: string;
  residual_score: number;
  required_levels: string[];
  requested_by: string;
  requested_at: string;
};
export type Assinatura = { level: string; approver_id: string; decision: string; note: string | null; decided_at: string };

/**
 * O que este risco espera de uma segunda pessoa (097): a queda da nota (R5) ou o encerramento (R1).
 * Fica na ficha do risco, que existe para todo risco, com ou sem fornecedor. A tela só mostra o
 * formulário a quem pode decidir; quem confere papel, alçada, MFA e segregação é o banco
 * (approve_risk_review e decide_risk_closure).
 */
export function DecidirRisco({
  riskId,
  categoria,
  dono,
  queda,
  podeDecidirQueda,
  encerramento,
  assinaturas,
  arquivos,
  minhaVez,
  equipe,
  nome,
}: {
  riskId: string;
  categoria: string;
  dono: string;
  queda?: PedidoQueda;
  podeDecidirQueda: boolean;
  encerramento?: PedidoEncerramento;
  assinaturas: Assinatura[];
  arquivos: { id: string; file_name: string }[];
  /** Nível que esta pessoa assina agora (my_pending_risk_closures). */
  minhaVez?: string;
  equipe: boolean;
  nome: (uid: string | null) => string | null;
}) {
  if (!queda && !encerramento) return null;
  const depois = queda ? queda.res_likelihood * queda.res_impact : 0;
  return (
    <Card id="decidir" className="scroll-mt-6 space-y-4 border-warning p-5">
      {queda && (
        <section aria-labelledby="queda-titulo" className="space-y-3">
          <h2 id="queda-titulo" className="text-lg font-semibold">Pedido para baixar a nota</h2>
          <p className="text-sm">
            Hoje o risco vale <strong>{queda.before_residual}, {LEVEL_LABEL[riskLevel(queda.before_residual)]}</strong>. O pedido é para{" "}
            <strong>{depois}, {LEVEL_LABEL[riskLevel(depois)]}</strong>
            {queda.likelihood * queda.impact !== queda.before_inherent && `, com a nota antes dos controles indo de ${queda.before_inherent} para ${queda.likelihood * queda.impact}`}
            {queda.category !== categoria && `, na categoria ${RISK_CATEGORIES[queda.category as keyof typeof RISK_CATEGORIES] ?? queda.category}`}. Até a decisão, vale a nota de hoje.
          </p>
          <p className="break-words text-sm text-muted-foreground">{queda.note}</p>
          <p className="text-xs text-muted-foreground">Pedido por {nome(queda.requested_by) ?? "pessoa da equipe"}, em {diaHora(queda.requested_at)}.</p>
          {podeDecidirQueda ? (
            <ActionForm action={decidirQueda.bind(null, riskId, queda.id)} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="queda-nota">Justificativa</Label>
                <Textarea id="queda-nota" name="note" rows={2} required minLength={10} maxLength={1000} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" name="decision" value="aprovado">Aprovar a nota menor</Button>
                <Button type="submit" name="decision" value="rejeitado" variant="outline">Recusar</Button>
              </div>
            </ActionForm>
          ) : (
            <p className="text-sm font-medium">Esperando o CISO ou o comitê.</p>
          )}
        </section>
      )}

      {encerramento && (
        <section aria-labelledby="encerramento-titulo" className="space-y-3">
          <h2 id="encerramento-titulo" className="text-lg font-semibold">Pedido para encerrar o risco</h2>
          <p className="text-sm">O risco segue aberto, com nota {encerramento.residual_score}, até todas as assinaturas abaixo.</p>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Motivo</dt>
              <dd className="mt-0.5 break-words font-medium">{encerramento.reason}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Prova</dt>
              <dd className="mt-0.5 break-words font-medium">
                {encerramento.evidence}
                {arquivos.map((f) => (
                  <a key={f.id} href={`/evidencia/${f.id}`} className="block text-primary-text underline underline-offset-2">{f.file_name}</a>
                ))}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">Pedido por {nome(encerramento.requested_by) ?? "pessoa da equipe"}, em {diaHora(encerramento.requested_at)}.</p>
          <ol className="divide-y border-t">
            {encerramento.required_levels.map((level) => {
              const sig = assinaturas.find((s) => s.level === level);
              return (
                <li key={level} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-medium">{APPROVAL_LEVEL[level]}</p>
                    <p className="text-xs text-muted-foreground">
                      {sig ? nome(sig.approver_id) ?? "Pessoa da equipe" : level === "owner" ? dono : "Qualquer pessoa com este papel"}
                      {sig?.note && `: "${sig.note}"`}
                    </p>
                  </div>
                  <p className={cn("text-right", minhaVez === level && "font-semibold")}>
                    {sig ? `Assinou em ${diaHora(sig.decided_at)}` : minhaVez === level ? "Falta você" : "Aguardando"}
                  </p>
                </li>
              );
            })}
          </ol>
          {minhaVez && (
            <ActionForm action={assinarEncerramento.bind(null, riskId, encerramento.id, minhaVez)} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="encerramento-nota">Nota</Label>
                <Textarea id="encerramento-nota" name="note" rows={2} maxLength={1000} aria-describedby="encerramento-ajuda" />
                <p id="encerramento-ajuda" className="text-xs text-muted-foreground">Opcional para assinar. Para recusar, escreva o motivo (mínimo 10 caracteres). Vai para a trilha de auditoria.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" name="decision" value="aprovado">Assinar o encerramento</Button>
                <Button type="submit" name="decision" value="rejeitado" variant="outline">Recusar com motivo</Button>
              </div>
            </ActionForm>
          )}
          {equipe && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Cancelar este pedido</summary>
              <ActionForm action={cancelarEncerramento.bind(null, riskId, encerramento.id)} className="mt-3 space-y-3">
                <div className="space-y-2">
                  <Label htmlFor="cancelar-motivo">Motivo do cancelamento</Label>
                  <Textarea id="cancelar-motivo" name="note" rows={2} required minLength={10} maxLength={1000} />
                </div>
                <Button type="submit" variant="outline">Cancelar o pedido</Button>
              </ActionForm>
            </details>
          )}
        </section>
      )}
    </Card>
  );
}
