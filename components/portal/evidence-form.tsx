"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { AlertCircle, Loader2, Paperclip } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { registerEvidence, vendorSubmitEvidence } from "@/app/fornecedor/actions";
import { EVIDENCE_BUCKET, EVIDENCE_MAX_BYTES, EVIDENCE_MAX_FILES, EVIDENCE_TYPES } from "@/lib/evidence/rules";
import { plural } from "@/lib/plural";

/**
 * Vendor evidence: description (required) and up to 5 files
 * (PDF, PNG, JPG, 5 MB each). Files go straight to the private bucket with
 * the vendor's session; the server checks and registers each one.
 * 108: the draft stays in this browser tab (sessionStorage, never on the server) until it is sent, and an error keeps
 * what was typed. A returned text does not come back filled in: it is shown above, next to the reason.
 */
export function EvidenceForm({ actionId, alreadySent }: { actionId: string; alreadySent: number }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [sent, setSent] = useState(0);
  const [recovered, setRecovered] = useState(false);
  const room = Math.max(0, EVIDENCE_MAX_FILES - alreadySent - sent);
  const draftKey = `centerline:rascunho-correcao-${actionId}`;

  useEffect(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(draftKey) ?? "null") as { evidence?: string; remaining?: string } | null;
      if (!d || !formRef.current || !(d.evidence || d.remaining)) return;
      for (const k of ["evidence", "remaining"] as const) (formRef.current.elements.namedItem(k) as HTMLTextAreaElement).value = d[k] ?? "";
      setRecovered(true);
    } catch {
      /* rascunho ilegível: começa vazio */
    }
  }, [draftKey]);

  function saveDraft() {
    const fd = new FormData(formRef.current!);
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ evidence: fd.get("evidence"), remaining: fd.get("remaining") }));
    } catch {
      /* o navegador não deixou: segue sem rascunho */
    }
  }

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
        setSent((n) => n + 1);
      }
      // Já registrados: tentar de novo depois de um erro no texto não manda os arquivos outra vez.
      if (fileRef.current) fileRef.current.value = "";
      setProgress("Registrando a evidência…");
      try {
        sessionStorage.removeItem(draftKey); // o envio certo sai desta página
      } catch {
        /* nada */
      }
      let falha: string | null = null;
      try {
        falha = (await vendorSubmitEvidence(actionId, fd))?.error ?? null;
      } catch (e) {
        unstable_rethrow(e); // envio certo: a ação redireciona
        falha = "Não foi possível enviar agora. O texto continua aqui; tente de novo.";
      }
      if (falha) {
        saveDraft();
        setError(falha);
      }
    });
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} onInput={saveDraft} className="space-y-4">
      {recovered && <p role="status" className="text-sm text-muted-foreground">Recuperamos o texto que você tinha começado nesta aba.</p>}
      <div className="space-y-1">
        <Label htmlFor={`fl-${actionId}`} className="flex items-center gap-1">
          <Paperclip className="size-4" aria-hidden="true" /> {alreadySent > 0 ? "Anexar outro arquivo" : "Anexar arquivo"}
        </Label>
        <input
          ref={fileRef}
          id={`fl-${actionId}`}
          type="file"
          multiple
          disabled={room === 0}
          aria-describedby={`fl-${actionId}-dica`}
          accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
          className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-card file:px-3 file:py-1.5 file:text-sm"
        />
        <p id={`fl-${actionId}-dica`} className="text-xs text-muted-foreground">
          PDF, PNG ou JPG, até 5 MB cada. {room === 0 ? "O limite de arquivos desta correção acabou." : `Cabem mais ${room}.`} Depois de enviado, o arquivo não pode ser trocado nem apagado (trilha de auditoria). Sem arquivo, o analista pode devolver a correção.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`ev-${actionId}`} className="block">O que mudou</Label>
        <Textarea id={`ev-${actionId}`} name="evidence" required minLength={10} maxLength={2000}
          placeholder="Ex.: a política agora traz o prazo de cada dado e a forma de descarte" aria-describedby={`ev-${actionId}-dica`} />
        <p id={`ev-${actionId}-dica`} className="text-xs text-muted-foreground">Pelo menos 10 caracteres: o que foi corrigido e o que o arquivo mostra.</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`rm-${actionId}`} className="block">O que falta (só se a entrega for parcial)</Label>
        <Textarea id={`rm-${actionId}`} name="remaining" minLength={10} maxLength={180} rows={2}
          placeholder="Ex.: revisar os acessos de duas contas" aria-describedby={`rm-${actionId}-dica`} />
        <p id={`rm-${actionId}-dica`} className="text-xs text-muted-foreground">Deixe em branco se está tudo pronto. Se faltar algo, o analista confere a parte entregue e abre outra correção para o resto.</p>
      </div>
      {error && (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <span>{error}</span>
        </Alert>
      )}
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden="true" />} {pending ? progress ?? "Enviando…" : "Enviar para análise"}
      </Button>
    </form>
  );
}
