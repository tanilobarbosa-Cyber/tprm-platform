import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dia } from "@/lib/datas";
import { mudancas, type RespostasTier } from "@/lib/vendors/edicao";

const fmt = (d: string | null) => (d ? dia(d) : "–");

type Respostas = RespostasTier & { c_sensitive_at_scale?: boolean; integration_override_reason?: string | null };

export type TierRequest = {
  id: string;
  from_tier: number;
  to_tier: number;
  before: Respostas;
  after: Respostas;
  reason: string;
  status: string;
  requested_by: string;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
};

/**
 * Queda de tier (R3, migração 100): o pedido com o que muda, e os botões de quem pode agir.
 * A tela só escolhe o que mostrar; decide_tier_drop e cancel_tier_drop conferem tudo de novo.
 */
export function TierDrop({
  pedido: p,
  quem,
  decide,
  cancela,
}: {
  pedido: TierRequest;
  quem: (id: string | null) => string | null;
  decide?: (fd: FormData) => Promise<void>;
  cancela?: () => Promise<void>;
}) {
  const pendente = p.status === "pendente";
  const lista = mudancas(p.before, p.after);
  // As duas respostas que a edição não mostra ao lado, mas que também definem o tier: quem aprova vê tudo.
  const sim = (v?: boolean) => (v ? "Sim" : "Não");
  if (!!p.before.c_sensitive_at_scale !== !!p.after.c_sensitive_at_scale) {
    lista.push({ campo: "Trata dado sensível em escala", de: sim(p.before.c_sensitive_at_scale), para: sim(p.after.c_sensitive_at_scale) });
  }
  if ((p.before.integration_override_reason ?? "") !== (p.after.integration_override_reason ?? "")) {
    lista.push({ campo: 'Por que vale o "não" na integração', de: p.before.integration_override_reason || "Sem resposta", para: p.after.integration_override_reason || "Sem resposta" });
  }
  return (
    <Card id="queda-de-tier" className="scroll-mt-6 space-y-3 border-warning/40 p-5" aria-labelledby="queda-de-tier-titulo">
      <h2 id="queda-de-tier-titulo" className="text-lg font-semibold">
        {pendente ? "Queda de tier esperando o CISO" : "Queda de tier recusada"}: Tier {p.from_tier} para Tier {p.to_tier}
      </h2>
      <p className="text-sm text-muted-foreground">
        Pedido por {quem(p.requested_by) ?? "pessoa da equipe"} em {fmt(p.requested_at)}.
        {pendente ? ` O fornecedor continua Tier ${p.from_tier} até a decisão.` : ""}
      </p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 [&>*]:min-w-0">
        {lista.map((m) => (
          <div key={m.campo}>
            <dt className="text-xs text-muted-foreground">{m.campo}</dt>
            <dd className="font-medium">{m.de} para {m.para}</dd>
          </div>
        ))}
        <div className="sm:col-span-2">
          <dt className="text-xs text-muted-foreground">Motivo do pedido</dt>
          <dd className="break-words">{p.reason}</dd>
        </div>
        {!pendente && (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Motivo da recusa</dt>
            <dd className="break-words">
              {p.decision_note} ({quem(p.decided_by) ?? "CISO"}, {fmt(p.decided_at)})
            </dd>
          </div>
        )}
      </dl>
      {pendente && decide && (
        <ActionForm action={decide} className="space-y-3 border-t pt-4">
          <div className="space-y-2">
            <Label htmlFor="tier-note">Observação (obrigatória para recusar, mínimo 10 caracteres)</Label>
            <Input id="tier-note" name="note" maxLength={1000} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" name="decisao" value="aprovar">Aprovar a queda</Button>
            <Button type="submit" name="decisao" value="recusar" variant="outline">Recusar</Button>
          </div>
        </ActionForm>
      )}
      {pendente && cancela && (
        <ActionForm action={cancela} className="border-t pt-4">
          <Button type="submit" variant="outline">Cancelar o pedido</Button>
        </ActionForm>
      )}
    </Card>
  );
}
