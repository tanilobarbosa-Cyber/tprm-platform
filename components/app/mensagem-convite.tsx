"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { textoConvite } from "@/lib/visitantes";

const semMudanca = () => () => {};

/** Convite pronto (página 38): mostra a mensagem inteira antes de copiar. O endereço é o desta instalação. */
export function MensagemConvite({ nome, email, dias, valeAte }: { nome: string; email: string; dias: number; valeAte: string }) {
  const [copiada, setCopiada] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const origem = useSyncExternalStore(semMudanca, () => window.location.origin, () => "");
  const texto = textoConvite({ nome, email, dias, valeAte, origem });

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setFalhou(false);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 2500);
    } catch {
      setFalhou(true); // navegador sem permissão de área de transferência
    }
  }

  return (
    <div className="space-y-3">
      <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 text-sm">{texto}</p>
      <Button type="button" className="w-full" onClick={copiar}>
        {copiada ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        {copiada ? "Copiada" : "Copiar mensagem"}
      </Button>
      <p role="status" className="text-sm">
        {falhou ? "O navegador não deixou copiar. Selecione o texto acima e copie." : copiada ? "Mensagem copiada." : ""}
      </p>
    </div>
  );
}
