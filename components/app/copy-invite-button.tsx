"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Copies the invite message for the admin to send by LinkedIn or Gmail. The
 * platform sends no invite e-mail; this text holds no secret, only the public
 * entry address of this deployment.
 */
export function CopyInviteButton({ name, email, days }: { name: string; email: string; days?: number }) {
  const [done, setDone] = useState(false);
  async function copy() {
    const url = `${window.location.origin}/visitante/entrar`;
    const access = days
      ? `Depois do primeiro acesso, você tem ${days} ${days === 1 ? "dia" : "dias"} de acesso somente leitura.`
      : "Depois do primeiro acesso, o acesso é somente leitura pelo período que combinamos.";
    const text = [
      `Olá, ${name},`,
      "",
      "Obrigado pelo interesse na Plataforma TPRM, meu projeto de portfólio em gestão de risco de terceiros.",
      "",
      `Liberei seu acesso: entre em ${url} com este e-mail (${email}). Você vai receber um código por e-mail e, no primeiro acesso, configura o MFA com um app autenticador.`,
      "",
      `O convite vale por 7 dias e só pode ser usado uma vez. ${access}`,
      "",
      "Todos os dados são sintéticos. Sugestão de roteiro: abra o fornecedor Épsilon e siga da due diligence até a carta de aceite.",
      "",
      "Tanilo Barbosa",
    ].join("\n");
    await navigator.clipboard.writeText(text);
    setDone(true);
    setTimeout(() => setDone(false), 2500);
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={copy} aria-live="polite">
      {done ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {done ? "Copiada" : "Copiar mensagem de convite"}
    </Button>
  );
}
