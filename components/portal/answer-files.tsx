"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Paperclip } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { registerAnswerEvidence } from "@/app/fornecedor/questionario-actions";
import { ANSWER_MAX_FILES, EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, EVIDENCE_TYPES, formatBytes } from "@/lib/evidence/rules";
import { plural } from "@/lib/plural";

/**
 * File evidence for one question. Uploads right after the vendor picks the
 * files (no nested form): straight to the private bucket with the contact's
 * session, then the server checks type and hash and registers each one.
 */
// extra: arquivos a mais permitidos na pergunta com complemento pedido (migração 081: 3 a mais).
export function AnswerFiles({ assessmentId, position, alreadySent, extra = 0 }: { assessmentId: string; position: number; alreadySent: number; extra?: number }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const room = Math.max(0, ANSWER_MAX_FILES + extra - alreadySent);

  function onChange() {
    setError(null);
    const files = Array.from(ref.current?.files ?? []);
    if (files.length === 0) return;
    const reset = () => {
      if (ref.current) ref.current.value = "";
    };
    if (files.length > room) {
      reset();
      return setError(`Você pode anexar mais ${plural(room, "arquivo", "arquivos")} nesta pergunta.`);
    }
    for (const f of files) {
      if (!EVIDENCE_TYPES[f.type] || f.size < 1 || f.size > EVIDENCE_MAX_BYTES) {
        reset();
        return setError(`"${f.name}": só PDF, PNG ou JPG de até 5 MB.`);
      }
    }
    startTransition(async () => {
      const supabase = createClient();
      for (const [i, f] of files.entries()) {
        setProgress(`Enviando ${i + 1} de ${files.length}…`);
        const path = `q/${assessmentId}/${position}/${crypto.randomUUID()}.${EVIDENCE_TYPES[f.type]}`;
        const { error: upError } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, f, { contentType: f.type, upsert: false });
        if (upError) {
          setProgress(null);
          reset();
          return setError(`Não foi possível enviar "${f.name}". Confira o tipo, o tamanho e se o prazo ainda está aberto.`);
        }
        const res = await registerAnswerEvidence(path, f.name);
        if (!res.ok) {
          setProgress(null);
          reset();
          return setError(res.error);
        }
      }
      setProgress(null);
      reset();
      router.refresh();
    });
  }

  return (
    <div className="space-y-1">
      <label htmlFor={`f-${position}`} className="flex items-center gap-1 text-xs text-muted-foreground">
        <Paperclip className="size-3" aria-hidden="true" /> Anexar arquivo (obrigatório para Sim/Parcial · PDF, PNG ou JPG · até {formatBytes(EVIDENCE_MAX_BYTES)} · restam {room})
      </label>
      <input
        ref={ref}
        id={`f-${position}`}
        type="file"
        multiple
        disabled={room === 0 || pending}
        onChange={onChange}
        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
        className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-3 file:py-1.5 file:text-sm"
      />
      {pending && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground" role="status">
          <Loader2 className="size-3 animate-spin" aria-hidden="true" /> {progress ?? "Enviando…"}
        </p>
      )}
      {error && (
        <p className="flex items-center gap-1 text-xs text-destructive" role="alert">
          <AlertCircle className="size-3" aria-hidden="true" /> {error}
        </p>
      )}
    </div>
  );
}
