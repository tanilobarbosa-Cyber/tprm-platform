"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle, Loader2, Paperclip } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { registerEvidence, vendorSubmitEvidence } from "@/app/fornecedor/actions";
import { EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, EVIDENCE_MAX_FILES, EVIDENCE_TYPES, formatBytes } from "@/lib/evidence/rules";
import { plural } from "@/lib/plural";

/**
 * Vendor evidence: description (required), optional note and up to 5 files
 * (PDF, PNG, JPG, 5 MB each). Files go straight to the private bucket with
 * the vendor's session; the server checks and registers each one.
 */
export function EvidenceForm({ actionId, alreadySent, defaultEvidence }: { actionId: string; alreadySent: number; defaultEvidence: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const room = Math.max(0, EVIDENCE_MAX_FILES - alreadySent);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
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
        if (upError) {
          setProgress(null);
          return setError(`Não foi possível enviar "${f.name}". Confira o tipo e o tamanho e tente de novo.`);
        }
        const res = await registerEvidence(path, f.name);
        if (!res.ok) {
          setProgress(null);
          return setError(res.error);
        }
      }
      setProgress("Registrando a evidência…");
      await vendorSubmitEvidence(actionId, fd);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`ev-${actionId}`} className="text-xs">Descrição da evidência (mín. 10 caracteres)</Label>
        <Textarea id={`ev-${actionId}`} name="evidence" required minLength={10} maxLength={2000} defaultValue={defaultEvidence}
          placeholder="O que foi corrigido e o que prova a correção" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`cm-${actionId}`} className="text-xs">Observação (opcional)</Label>
        <Textarea id={`cm-${actionId}`} name="comment" maxLength={1000} rows={2} placeholder="Ex.: ver página 3 do relatório anexo" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`fl-${actionId}`} className="flex items-center gap-1 text-xs">
          <Paperclip className="size-3" aria-hidden="true" /> Arquivos (opcional · PDF, PNG ou JPG · até {formatBytes(EVIDENCE_MAX_BYTES)} cada · restam {room})
        </Label>
        <input
          ref={fileRef}
          id={`fl-${actionId}`}
          type="file"
          multiple
          disabled={room === 0}
          accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
          className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-3 file:py-1.5 file:text-sm"
        />
        <p className="text-[11px] text-muted-foreground">Depois de enviado, o arquivo não pode ser trocado nem apagado (trilha de auditoria).</p>
      </div>
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{error}</span>
        </Alert>
      )}
      <Button type="submit" size="sm" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {pending ? progress ?? "Enviando…" : "Enviar evidência"}
      </Button>
    </form>
  );
}
