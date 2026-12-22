"use client";

import { useId, useRef, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";

/**
 * Confirmação do que não tem volta (WCAG 3.3.4; padrão IBM Carbon "danger modal").
 * Fica DENTRO do <form>: o botão abre um <dialog> nativo (foco preso e Esc
 * cancelam sem código extra) e só o botão da janela envia o formulário.
 *
 * Regras do guia de telas:
 * - use só em ação sem volta (decidir, concluir, iniciar revisão, encerrar acesso);
 * - `consequence` diz o que acontece e o que deixa de ser possível;
 * - `confirmLabel` repete a ação ("Concluir avaliação"), nunca "OK" ou "Sim";
 * - o foco começa em "Voltar", para Enter não confirmar por engano;
 * - campo obrigatório vazio barra antes de abrir a janela (o erro aparece no campo).
 * A confirmação é só de tela: a regra continua no banco (permissão, trilha).
 */
export function ConfirmSubmit({
  label,
  title,
  consequence,
  confirmLabel,
  name,
  value,
  variant = "default",
  confirmVariant = "default",
  size,
  className,
}: {
  label: ReactNode;
  title: string;
  consequence: ReactNode;
  confirmLabel: string;
  name?: string;
  value?: string;
  variant?: ButtonProps["variant"];
  /** "destructive" quando a ação apaga, recusa ou corta acesso; "default" quando conclui ou aprova. */
  confirmVariant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={(e) => {
          // Campo obrigatório vazio: o navegador mostra o erro no campo antes de abrir a janela.
          const form = e.currentTarget.form;
          if (form && !form.reportValidity()) return;
          ref.current?.showModal();
        }}>
        {label}
      </Button>
      <dialog
        ref={ref}
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-consequencia`}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-black/50"
      >
        <h2 id={`${id}-titulo`} className="text-lg font-semibold">
          {title}
        </h2>
        <div id={`${id}-consequencia`} className="mt-2 text-sm text-muted-foreground">
          {consequence}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" autoFocus onClick={() => ref.current?.close()}>
            Voltar
          </Button>
          <Button type="submit" variant={confirmVariant} name={name} value={value}>
            {confirmLabel}
          </Button>
        </div>
      </dialog>
    </>
  );
}
