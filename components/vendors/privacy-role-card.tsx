import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { FlashError } from "@/components/ui/flash-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { PRIVACY_ROLES } from "@/lib/vendors/labels";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

type Ref = { id: string; name: string };

/**
 * Papel do fornecedor no tratamento (migração 035). Every member reads it; analyst, admin and
 * Encarregado edit it (docs/rbac.md). The database repeats every rule, so hiding the form is only UX.
 */
export function PrivacyRoleCard({
  action,
  role,
  parent,
  note,
  setAt,
  dataType,
  suboperators,
  operators,
  canEdit,
  ropaOps = null,
  showError,
  saved,
}: {
  action: (fd: FormData) => Promise<void>;
  role: keyof typeof PRIVACY_ROLES | null;
  parent: Ref | null;
  note: string | null;
  setAt: string | null;
  dataType: string | null;
  suboperators: Ref[];
  operators: Ref[];
  canEdit: boolean;
  /** ROPA operations with this vendor (036); null when the role does not read the ROPA. */
  ropaOps?: { id: string; code: string; name: string; status: string }[] | null;
  /** Database refusal for this card; shown here so it is not missed at the top of the page. */
  /** Mostra aqui o erro da última ação (lib/flash.ts), em vez do topo da página. */
  showError?: boolean;
  saved?: boolean;
}) {
  const current = role ? PRIVACY_ROLES[role] : null;
  return (
    <Card id="tratamento" className="scroll-mt-6 p-5">
      <h2 className="font-semibold">Papel no tratamento de dados pessoais</h2>
      {showError && <FlashError key={crypto.randomUUID()} prefix="Não salvo: " className="mt-3" />}
      {saved && (
        <Alert variant="info" role="status" className="mt-3">
          <CircleCheck aria-hidden="true" />
          <span>Papel salvo e registrado na trilha de auditoria.</span>
        </Alert>
      )}
      {current ? (
        <div className="mt-3 space-y-1 text-sm">
          <p>
            <strong>{current.label}</strong>
            {parent && (
              <>
                {" "}de{" "}
                <Link href={`/painel/fornecedores/${parent.id}#tratamento`} className="font-medium text-primary hover:underline">
                  {parent.name}
                </Link>
              </>
            )}
          </p>
          <p className="text-muted-foreground">{current.hint}</p>
          {setAt && <p className="text-xs text-muted-foreground">Definido em {dia(setAt)}{note ? ` · motivo: ${note}` : ""}</p>}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          Ainda não classificado. {dataType && dataType !== "nenhum" ? "O tiering diz que o fornecedor trata dado pessoal." : ""}
        </p>
      )}
      {suboperators.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-medium">Suboperadores cadastrados</p>
          <ul className="mt-1 list-inside list-disc text-muted-foreground">
            {suboperators.map((s) => (
              <li key={s.id}>
                <Link href={`/painel/fornecedores/${s.id}#tratamento`} className="text-primary hover:underline">{s.name}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ropaOps && (
        <div className="mt-3 text-sm">
          <p className="font-medium">Operações do inventário (ROPA) com este fornecedor</p>
          {ropaOps.length === 0 ? (
            <p className="mt-1 text-muted-foreground">
              Nenhuma.{" "}
              <Link href="/painel/privacidade/ropa" className="text-primary underline underline-offset-2">Ligar pelo inventário</Link>
              {" "}(na tela da operação, em &quot;Fornecedores que participam&quot;).
            </p>
          ) : (
            <ul className="mt-1 list-inside list-disc text-muted-foreground">
              {ropaOps.map((o) => (
                <li key={o.id}>
                  <Link href={`/painel/privacidade/ropa/${o.id}#fornecedores`} className="text-primary hover:underline">
                    {o.code} {o.name}
                  </Link>
                  {o.status === "encerrada" && " (encerrada)"}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {canEdit && (
        <ActionForm action={action} className="mt-4 space-y-3 border-t pt-4">
          <div className="space-y-2">
            <Label htmlFor="privacy_role">Papel</Label>
            <Select id="privacy_role" name="privacy_role" defaultValue={role ?? ""}>
              <option value="">Não classificado</option>
              {Object.entries(PRIVACY_ROLES).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="privacy_role_parent_id">Operador que contratou (só para suboperador)</Label>
            <Select id="privacy_role_parent_id" name="privacy_role_parent_id" defaultValue={parent?.id ?? ""}>
              <option value="">Nenhum</option>
              {operators.map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </Select>
            {operators.length === 0 && (
              <p className="text-xs text-muted-foreground">Nenhum outro fornecedor está cadastrado como operador ainda.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="privacy_role_note">
              Motivo{role ? " (obrigatório, mínimo 10 caracteres)" : " (opcional na primeira classificação)"}
            </Label>
            <Textarea
              id="privacy_role_note"
              name="privacy_role_note"
              maxLength={1000}
              required={!!role}
              minLength={role ? 10 : undefined} placeholder="Ex.: cláusula 4 do contrato sintético define o fornecedor como operador" />
          </div>
          <Button type="submit" variant="outline">Salvar papel</Button>
        </ActionForm>
      )}
    </Card>
  );
}
