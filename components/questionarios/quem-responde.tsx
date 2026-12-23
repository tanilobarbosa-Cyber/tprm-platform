"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * "Quem vai responder" (UX-17f3, página 20): contato do fornecedor ou outra pessoa.
 * Mostra o e-mail antes de enviar. O servidor confere de novo (lib/questionarios/enviar.ts).
 */
export function QuemResponde({ contatos }: { contatos: { id: string; name: string; email: string }[] }) {
  const [escolha, setEscolha] = useState(contatos[0]?.id ?? "outra");
  const atual = contatos.find((c) => c.id === escolha);
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-medium">Quem vai responder</legend>
      <div className="grid gap-2 sm:grid-cols-2 [&>*]:min-w-0">
        {contatos.map((c) => (
          <label key={c.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
            <input type="radio" name="quem" value={c.id} checked={escolha === c.id} onChange={() => setEscolha(c.id)} className="size-4" />
            <span className="min-w-0 truncate">{c.name}</span>
          </label>
        ))}
        <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
          <input type="radio" name="quem" value="outra" checked={escolha === "outra"} onChange={() => setEscolha("outra")} className="size-4" />
          Outra pessoa
        </label>
      </div>
      {atual ? (
        <div className="text-sm">
          <p className="text-xs text-muted-foreground">E-mail</p>
          <p className="font-medium break-all">{atual.email}</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          <div className="space-y-1.5">
            <Label htmlFor="contact_name">Nome (fictício)</Label>
            <Input id="contact_name" name="contact_name" required minLength={2} maxLength={120} autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contact_email">E-mail</Label>
            <Input id="contact_email" name="contact_email" type="email" required maxLength={200} placeholder="nome@example.com" autoComplete="off" />
          </div>
        </div>
      )}
    </fieldset>
  );
}
