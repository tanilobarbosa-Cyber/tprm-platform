"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle, Loader2, Paperclip } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { closeRisk } from "@/app/painel/fornecedores/findings-actions";
import { EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, EVIDENCE_TYPES, formatBytes } from "@/lib/evidence/rules";

/**
 * "Encerrar risco" (migrations 041 and 046): reason, evidence reference and one optional
 * file (PDF, PNG or JPG up to 5 MB). The file goes straight to the private bucket with the
 * analyst's own session; the server checks its real type, computes SHA-256 and the database
 * closes the risk and registers the file in one step. In offboarding the database requires
 * the file or the reference.
 */
export function CloseRiskForm({
  vendorId,
  riskId,
  offboarding,
  fromSheet = false,
  wide = false,
}: {
  vendorId: string | null;
  riskId: string;
  offboarding: boolean;
  /** UX-17g7: na ficha do risco, volta para a ficha depois de encerrar. */
  fromSheet?: boolean;
  wide?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    const reason = String(fd.get("reason") ?? "");
    const evidence = String(fd.get("evidence") ?? "");
    const file = fileRef.current?.files?.[0] ?? null;

    // Same rule as reason_ok() in the database, checked here first so a file is never uploaded
    // for a closing the database would refuse (an orphan file would stay in the bucket).
    const words = new Set(reason.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2));
    if (reason.trim().length < 10 || words.size < 2) return setError("Motivo: pelo menos 10 caracteres e duas palavras diferentes.");
    if (file) {
      if (!EVIDENCE_TYPES[file.type]) return setError("Só PDF, PNG ou JPG.");
      if (file.size < 1 || file.size > EVIDENCE_MAX_BYTES) return setError(`Máximo ${formatBytes(EVIDENCE_MAX_BYTES)}.`);
    } else if (offboarding && evidence.trim().length < 3) {
      return setError("Em offboarding, anexe o arquivo ou escreva a referência da evidência.");
    }

    startTransition(async () => {
      let filePath: string | null = null;
      if (file) {
        filePath = `r/${riskId}/${crypto.randomUUID()}.${EVIDENCE_TYPES[file.type]}`;
        const { error: upError } = await createClient()
          .storage.from(EVIDENCE_BUCKET)
          .upload(filePath, file, { contentType: file.type, upsert: false });
        if (upError) return setError("Não foi possível enviar o arquivo. Confira o tipo e o tamanho (até 3 por risco).");
      }
      const res = await closeRisk(vendorId, riskId, { reason, evidence, filePath, fileName: file?.name ?? null }, fromSheet);
      if (res && !res.ok) setError(res.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className={wide ? "mt-3 max-w-md space-y-2" : "mt-1 w-60 space-y-1"}>
      <Input name="reason" required minLength={10} maxLength={1000} placeholder="Por que o risco deixou de existir" aria-label="Motivo do encerramento" className="h-8 text-xs" />
      <Input name="evidence" maxLength={500} placeholder={offboarding ? "Referência (ex.: certificado nº)" : "Referência (opcional)"} aria-label="Referência da evidência" className="h-8 text-xs" />
      <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Paperclip className="size-3" aria-hidden="true" /> Arquivo {offboarding ? "(ou a referência acima)" : "(opcional)"} · PDF, PNG ou JPG até {formatBytes(EVIDENCE_MAX_BYTES)}
      </label>
      <input
        ref={fileRef}
        type="file"
        aria-label="Arquivo de evidência do encerramento"
        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
        className="block w-full text-[11px] file:mr-2 file:rounded-md file:border file:bg-card file:px-2 file:py-1 file:text-[11px]"
      />
      <p className="text-[10px] text-muted-foreground">O arquivo não pode ser trocado nem apagado depois (trilha de auditoria).</p>
      {error && (
        <p role="alert" className="flex items-start gap-1 text-destructive">
          <AlertCircle className="mt-0.5 size-3 shrink-0" aria-hidden="true" /> {error}
        </p>
      )}
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} Encerrar risco
      </Button>
    </form>
  );
}
