"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { MessageSquarePlus, X } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/field";
import { dia } from "@/lib/datas";

/**
 * Pedido de complemento direto na pergunta (UX-14c, migração 082).
 *
 * Mercado: ServiceNow TPRM ("Follow up" + comentário em cada pergunta), Scrut e Vanta comentam
 * pergunta por pergunta e enviam tudo de uma vez. Aqui:
 *  - cada linha da tabela Respostas tem o botão "Pedir complemento", que abre o campo
 *    "O que falta" daquela pergunta (ação perto do objeto);
 *  - uma barra fixa no rodapé mostra quantas perguntas estão marcadas, o prazo já preenchido
 *    (com o limite escrito) e o botão que envia o pedido;
 *  - os campos das linhas pertencem ao formulário da barra pelo atributo form="complemento",
 *    então o envio continua sendo uma ação de servidor comum.
 */
const FORM_ID = "complemento";

type Ctx = { marked: number[]; toggle: (p: number) => void; clear: () => void };
const PickerCtx = createContext<Ctx | null>(null);

export function ComplementProvider({ children }: { children: ReactNode }) {
  const [marked, setMarked] = useState<number[]>([]);
  const toggle = (p: number) => setMarked((m) => (m.includes(p) ? m.filter((x) => x !== p) : [...m, p].sort((a, b) => a - b)));
  return <PickerCtx.Provider value={{ marked, toggle, clear: () => setMarked([]) }}>{children}</PickerCtx.Provider>;
}

/** Botão e campo "O que falta" de uma pergunta. */
export function ComplementToggle({ position }: { position: number }) {
  const ctx = useContext(PickerCtx);
  const ref = useRef<HTMLTextAreaElement>(null);
  const on = !!ctx?.marked.includes(position);
  const [justOpened, setJustOpened] = useState(false);
  useEffect(() => {
    if (on && justOpened) ref.current?.focus();
  }, [on, justOpened]);
  if (!ctx) return null;
  if (!on) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-2 h-9 gap-1.5 text-xs"
        onClick={() => {
          setJustOpened(true);
          ctx.toggle(position);
        }}
      >
        <MessageSquarePlus className="size-3.5" aria-hidden="true" />
        Pedir complemento<span className="sr-only"> na pergunta {position}</span>
      </Button>
    );
  }
  const id = `cnote-${position}`;
  return (
    <div className="mt-2 space-y-1 rounded-md border-l-4 border-warning bg-warning/10 p-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium">O que falta na pergunta {position}</label>
        <button
          type="button"
          onClick={() => ctx.toggle(position)}
          className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden="true" /> Tirar<span className="sr-only"> o pedido da pergunta {position}</span>
        </button>
      </div>
      <Textarea
        ref={ref}
        id={id}
        name={`cnote_${position}`}
        form={FORM_ID}
        required
        minLength={10}
        maxLength={500}
        rows={2}
        aria-describedby={`${id}-help`}
        className="bg-background text-sm"
      />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        De 10 a 500 caracteres. O fornecedor lê este texto junto da pergunta; não escreva dado pessoal.
      </p>
    </div>
  );
}

/** Barra fixa no rodapé: quantas perguntas, prazo pronto e envio. Só aparece com pergunta marcada. */
export function ComplementBar({
  action,
  defaultDue,
  minDue,
  maxDue,
}: {
  action: (fd: FormData) => unknown;
  defaultDue: string;
  minDue: string;
  maxDue: string;
}) {
  const ctx = useContext(PickerCtx);
  if (!ctx) return null;
  const n = ctx.marked.length;
  return (
    <div className={n === 0 ? "hidden" : "sticky bottom-3 z-20"}>
      <ActionForm
        id={FORM_ID}
        action={action}
        className="flex flex-wrap items-end gap-x-4 gap-y-2 rounded-lg border border-foreground/20 bg-card p-3 shadow-lg"
      >
        <p className="min-w-40 flex-1 text-sm" role="status">
          <strong>{n === 1 ? "1 pergunta marcada" : `${n} perguntas marcadas`}</strong>
          <span className="block text-xs text-muted-foreground">
            Só {n === 1 ? "ela fica aberta" : "elas ficam abertas"} para o fornecedor; as outras respostas ficam travadas.
          </span>
        </p>
        <div className="space-y-1">
          <label htmlFor="complement-due" className="block text-xs font-medium">Novo prazo</label>
          <Input
            id="complement-due"
            name="due_date"
            type="date"
            required
            defaultValue={defaultDue}
            min={minDue}
            max={maxDue}
            aria-describedby="complement-due-help"
            className="h-9 w-40"
          />
          <p id="complement-due-help" className="text-xs text-muted-foreground">Até {dia(maxDue)} (60 dias)</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={ctx.clear}>Limpar</Button>
          <Button type="submit" size="sm">Enviar pedido ao fornecedor</Button>
        </div>
      </ActionForm>
    </div>
  );
}
