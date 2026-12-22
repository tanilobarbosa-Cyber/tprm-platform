"use client";

import { useEffect, useRef } from "react";
import { fieldErrorId } from "@/components/ui/field-error";

export type FieldProblem = { field: string; label: string; message: string };

/**
 * Resumo de erros no topo do formulário (padrão GOV.UK "error summary").
 * Recebe o foco ao aparecer, para quem usa teclado ou leitor de tela saber
 * que o envio falhou, e cada item leva ao campo com problema.
 * Com um erro só, o FieldError no campo basta; use o resumo a partir de dois.
 */
export function ErrorSummary({ problems, title = "Corrija antes de enviar" }: { problems: FieldProblem[]; title?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = problems.map((p) => p.field + p.message).join("|");

  useEffect(() => {
    if (key) ref.current?.focus();
  }, [key]);

  if (problems.length === 0) return null;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      aria-labelledby="resumo-erros-titulo"
      className="rounded-lg border-2 border-destructive/60 bg-destructive/5 px-4 py-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <h2 id="resumo-erros-titulo" className="font-semibold text-destructive">
        {title}
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {problems.map((p) => (
          <li key={p.field}>
            <a
              href={`#${p.field}`}
              aria-describedby={fieldErrorId(p.field)}
              className="text-destructive underline underline-offset-2"
            >
              {p.label}: {p.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
