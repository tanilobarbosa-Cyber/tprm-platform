"use client";

import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Normas do Montar questionário (UX-17f2, página 19: "o total de perguntas muda na hora").
 * Marcar ou desmarcar uma norma troca o endereço sem rolar a tela, e o Resultado ao lado
 * é recalculado pelo servidor (o banco continua decidindo as perguntas). "Continuar" vai
 * para a etapa seguinte. Sem JavaScript, o formulário GET comum faz o mesmo com o botão.
 */
export function NormasForm({ id, proximo, atual, children }: { id: string; proximo: string; atual: string; children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const url = (form: HTMLFormElement, passo: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (k !== "passo" && String(v)) p.append(k, String(v));
    p.set("passo", passo);
    return `${path}?${p.toString()}`;
  };
  return (
    <form
      id={id}
      onChange={(e) => router.replace(url(e.currentTarget, atual), { scroll: false })}
      onSubmit={(e) => {
        e.preventDefault();
        router.push(url(e.currentTarget, proximo));
      }}
    >
      <input type="hidden" name="passo" value={proximo} />
      {children}
    </form>
  );
}
