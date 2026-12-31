"use client";

import { useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { registerInternalFile, submitAction } from "@/app/painel/fornecedores/findings-actions";
import { EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, EVIDENCE_MAX_FILES, EVIDENCE_TYPES } from "@/lib/evidence/rules";
import { plural } from "@/lib/plural";

/**
 * 107 (itens 53 e 55): evidence of an action sent by the team: text, optional files and what is still missing.
 * The error comes back here instead of reloading the page, so nothing typed is lost. Files only on actions the
 * vendor does not see (canAttach): the portal would show them to the vendor.
 */
export function ActionEvidenceForm({
  vendorId,
  riskId,
  actionId,
  canAttach,
  alreadySent,
  defaultEvidence,
}: {
  vendorId: string | null;
  riskId: string | null;
  actionId: string;
  canAttach: boolean;
  alreadySent: number;
  defaultEvidence: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [sent, setSent] = useState(0);
  const [pending, startTransition] = useTransition();
  const room = Math.max(0, EVIDENCE_MAX_FILES - alreadySent - sent);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setError(null);
    const fd = new FormData(e.currentTarget);
    const files = Array.from(fileRef.current?.files ?? []);
    if (files.length > room) return setError(`Você pode anexar mais ${plural(room, "arquivo", "arquivos")} nesta ação.`);
    for (const f of files) {
      if (!EVIDENCE_TYPES[f.type]) return setError(`"${f.name}": só PDF, PNG ou JPG.`);
      if (f.size < 1 || f.size > EVIDENCE_MAX_BYTES) return setError(`"${f.name}": máximo 5 MB.`);
    }
    startTransition(async () => {
      const supabase = createClient();
      for (const [i, f] of files.entries()) {
        setProgress(`Enviando arquivo ${i + 1} de ${files.length}…`);
        const path = `${actionId}/${crypto.randomUUID()}.${EVIDENCE_TYPES[f.type]}`;
        const { error: upError } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, f, { contentType: f.type, upsert: false });
        if (upError) return setError(`Não foi possível enviar "${f.name}". Confira o tipo e o tamanho e tente de novo.`);
        const res = await registerInternalFile(path, f.name);
        if (!res.ok) return setError(res.error);
        setSent((n) => n + 1);
      }
      // Já registrados: um novo envio depois de um erro no texto não manda os arquivos de novo.
      if (fileRef.current) fileRef.current.value = "";
      setProgress("Registrando a evidência…");
      const res = await submitAction(vendorId, riskId, actionId, String(fd.get("evidence") ?? ""), String(fd.get("remaining") ?? ""));
      if (res) setError(res.error);
    });
  }

  return (
    <form onSubmit={onSubmit} aria-busy={pending || undefined} className="mt-2 max-w-md space-y-3 text-sm">
      <div className="space-y-1">
        <Label htmlFor={`iev-${actionId}`}>O que prova a correção</Label>
        <Textarea id={`iev-${actionId}`} name="evidence" required minLength={10} maxLength={2000} rows={2} defaultValue={defaultEvidence} placeholder="Ex.: MFA ativo nas contas de administrador, relatório de 10/01" />
      </div>
      {canAttach && (
        <div className="space-y-1">
          <Label htmlFor={`ifl-${actionId}`}>Arquivos (opcional)</Label>
          <input
            ref={fileRef}
            id={`ifl-${actionId}`}
            type="file"
            multiple
            disabled={room === 0}
            aria-describedby={`ifl-${actionId}-dica`}
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-3 file:py-1.5 file:text-sm"
          />
          <p id={`ifl-${actionId}-dica`} className="text-xs text-muted-foreground">
            PDF, PNG ou JPG, até 5 MB cada. {room === 0 ? "O limite desta ação acabou." : `Cabem mais ${room}.`} Depois de enviado, o arquivo não sai da trilha.
          </p>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor={`irm-${actionId}`}>O que falta (só se a entrega for parcial)</Label>
        <Textarea id={`irm-${actionId}`} name="remaining" maxLength={180} rows={2} placeholder="Ex.: ativar MFA na conta de serviço legada" aria-describedby={`irm-${actionId}-dica`} />
        <p id={`irm-${actionId}-dica`} className="text-xs text-muted-foreground">Vira outra ação quando a parte entregue for validada.</p>
      </div>
      {error && <Alert variant="destructive" role="alert"><p>{error}</p></Alert>}
      <Button type="submit" size="sm" disabled={pending}>{pending ? progress ?? "Enviando…" : "Enviar para validação"}</Button>
    </form>
  );
}
