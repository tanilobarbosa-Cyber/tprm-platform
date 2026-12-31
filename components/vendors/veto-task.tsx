import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { dia } from "@/lib/datas";
import { VETO_FEITO } from "@/lib/vendors/labels";

export type VetoTask = {
  id: string;
  due_date: string;
  status: string;
  outcome: string | null;
  note: string | null;
  closed_by: string | null;
  closed_at: string | null;
};

/**
 * Fornecedor vetado (R14, migração 101): o dono de negócio restringe o uso ou sai, no prazo do achado crítico.
 * A tela só escolhe o que mostrar; close_veto_task confere de novo quem pode registrar.
 */
export function VetoTaskCard({
  tarefa: t,
  hoje,
  dono,
  quem,
  emUso,
  registra,
}: {
  tarefa: VetoTask;
  hoje: string;
  dono: string | null;
  quem: (id: string | null) => string | null;
  /** Fornecedor ativo ou em saída: não cabe "não era usado". */
  emUso: boolean;
  registra?: (fd: FormData) => Promise<void>;
}) {
  const aberta = t.status === "aberta";
  const vencida = aberta && t.due_date < hoje;
  return (
    <Card id="veto" className="scroll-mt-6 space-y-3 border-destructive/40 p-5" aria-labelledby="veto-titulo">
      <h2 id="veto-titulo" className="text-lg font-semibold">
        {aberta ? "Fornecedor vetado: restringir o uso ou sair" : `Fornecedor vetado: ${VETO_FEITO[t.outcome ?? ""]?.toLowerCase() ?? "tarefa concluída"}`}
      </h2>
      {aberta ? (
        <>
          <p className="text-sm">
            <span className={vencida ? "font-medium text-destructive" : "font-medium"}>{vencida ? `O prazo venceu em ${dia(t.due_date)}.` : `Prazo: ${dia(t.due_date)}.`}</span>{" "}
            <span className="text-muted-foreground">
              {dono ? `Quem faz: ${dono}, dono de negócio.` : "Este fornecedor está sem dono de negócio ativo: o analista define o dono ou registra o que foi feito."}
            </span>
          </p>
          <p className="text-sm text-muted-foreground">
            Bloqueie os acessos e pare de enviar dados, ou comece a saída. Se o fornecedor for reavaliado e aprovado, esta tarefa é cancelada.
          </p>
        </>
      ) : (
        <>
          <p className="whitespace-pre-line break-words text-sm">{t.note}</p>
          <p className="text-sm text-muted-foreground">
            Registrado por {quem(t.closed_by) ?? "pessoa da equipe"}{t.closed_at ? ` em ${dia(t.closed_at)}` : ""}.
          </p>
        </>
      )}
      {aberta && registra && (
        <ActionForm action={registra} className="space-y-3 border-t pt-4">
          <div className="space-y-2">
            <Label htmlFor="veto-outcome">O que foi feito</Label>
            <Select id="veto-outcome" name="outcome" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {Object.entries(VETO_FEITO)
                .filter(([k]) => k !== "sem_uso" || !emUso)
                .map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="veto-note">Descreva (mínimo 20 caracteres)</Label>
            <Textarea id="veto-note" name="note" required minLength={20} maxLength={1000} rows={3} aria-describedby="veto-dica" />
            <p id="veto-dica" className="text-xs text-muted-foreground">Ex.: acessos bloqueados em 10/01, chamado 123, envio de dados parado. Vai para a trilha de auditoria.</p>
          </div>
          <Button type="submit">Registrar</Button>
        </ActionForm>
      )}
    </Card>
  );
}
