"use client";

import { createContext, useContext, useEffect, useRef, useTransition, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { usePathname, useSearchParams } from "next/navigation";

type ServerAction = (fd: FormData) => unknown;

/**
 * Formulário que não apaga o que foi digitado quando o envio dá erro (UX-2, item 1;
 * WCAG 3.3.7 e GOV.UK "keep what the user entered").
 *
 * A ação que dá erro volta para a mesma página (lib/flash.ts) e o Next monta a página de
 * novo: os campos voltavam vazios ou com o valor antigo. Aqui:
 *  - no envio, o que foi digitado fica guardado só na memória da página (nunca em
 *    localStorage, cookie ou servidor), por no máximo 60 segundos;
 *  - se a página voltar sem `?ok=` (erro), os campos recebem de volta o que foi digitado;
 *  - se voltar com `?ok=` (deu certo), o guardado é descartado e o formulário fica limpo.
 * Arquivo anexado não volta (o navegador não deixa), e campo de senha nunca é guardado.
 * O `action` não vai para o <form>: com ele, o React limpa os campos ao fim da ação.
 * O painel já exige JavaScript (login com MFA). Botão com `formAction` próprio
 * (Aprovar/Recusar) segue o caminho padrão do React.
 */
const kept = new Map<string, { entries: [string, string][]; at: number }>();
const TTL_MS = 60_000;

function formKey(path: string, form: HTMLFormElement) {
  const names = Array.from(form.elements)
    .map((el) => (el as HTMLInputElement).name)
    .filter(Boolean);
  return `${path}|${form.id}|${names.join(",")}`;
}

function snapshot(form: HTMLFormElement): [string, string][] {
  const out: [string, string][] = [];
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.name || el.type === "password" || el.type === "file" || el.type === "hidden") continue;
    if ((el.type === "checkbox" || el.type === "radio") && !el.checked) continue;
    if (el.type === "submit" || el.type === "button") continue;
    out.push([el.name, el.value]);
  }
  return out;
}

function restore(form: HTMLFormElement, entries: [string, string][]) {
  const byName = new Map<string, string[]>();
  for (const [k, v] of entries) byName.set(k, [...(byName.get(k) ?? []), v]);
  const seen = new Map<string, number>();
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.name || el.type === "password" || el.type === "file" || el.type === "hidden") continue;
    if (el.type === "submit" || el.type === "button") continue;
    const values = byName.get(el.name) ?? [];
    if (el.type === "checkbox" || el.type === "radio") {
      el.checked = values.includes(el.value);
    } else {
      const i = seen.get(el.name) ?? 0;
      seen.set(el.name, i + 1);
      el.value = values[i] ?? "";
    }
  }
}

/** Envio em andamento no ActionForm mais próximo (para o botão mostrar "Analisando..."). */
const Enviando = createContext(false);

export function ActionForm({ action, onSubmit, ...props }: Omit<ComponentProps<"form">, "action"> & { action: ServerAction }) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const path = usePathname();
  const ok = useSearchParams().get("ok");

  // Volta da ação: sem `ok` foi erro, então devolve o que foi digitado.
  useEffect(() => {
    const form = ref.current;
    if (!form || pending) return;
    const key = formKey(path, form);
    const saved = kept.get(key);
    if (!saved) return;
    kept.delete(key);
    if (!ok && Date.now() - saved.at < TTL_MS) restore(form, saved.entries);
  }, [pending, ok, path]);

  return (
    <Enviando.Provider value={pending}>
      <form
        {...props}
        ref={ref}
        data-action-form=""
        aria-busy={pending || undefined}
        onSubmit={(e) => {
          // Segundo clique enquanto o primeiro roda: ignora (sem registro duplicado nem limite gasto à toa).
          if (pending) {
            e.preventDefault();
            return;
          }
          onSubmit?.(e);
          if (e.defaultPrevented) return;
          const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          if (submitter?.hasAttribute("formaction")) return; // ação própria do botão: caminho padrão
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form, submitter);
          kept.set(formKey(path, form), {
            entries: snapshot(form),
            at: Date.now(),
          });
          form.querySelectorAll("dialog[open]").forEach((d) => (d as HTMLDialogElement).close());
          startTransition(async () => {
            await action(fd);
          });
        }}
      />
    </Enviando.Provider>
  );
}

/**
 * Botão de enviar que mostra o andamento (UX-17f; achado do teste da UX-17e: o segundo clique em
 * "Analisar de novo" caiu no limite de 10 minutos porque a tela não mostrava que estava analisando).
 * Dentro de um ActionForm: fica travado e troca o texto enquanto a ação roda.
 */
export function BotaoEnviar({
  children,
  enviando,
  disabled,
  ...props
}: Omit<ComponentProps<typeof Button>, "type"> & { enviando: ReactNode }) {
  const pending = useContext(Enviando);
  return (
    <Button {...props} type="submit" disabled={disabled || pending} aria-live="polite">
      {pending ? enviando : children}
    </Button>
  );
}
