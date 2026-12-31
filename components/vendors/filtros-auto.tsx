"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Filtros que aplicam sozinhos, sem botão (UX-16b, página 13 do desenho; padrão de Linear,
 * Jira e ServiceNow). Mudar um seletor ou marcar uma caixa troca a URL na hora; na busca,
 * espera a pessoa parar de digitar (400 ms). A navegação é "suave" (router.replace sem
 * rolar): o foco continua no campo que a pessoa estava usando, e a contagem de resultados
 * é anunciada pela região viva da página (role="status"). Enter na busca também aplica.
 */
export function FiltrosAuto({ children, className, label = "Filtrar fornecedores" }: { children: ReactNode; className?: string; label?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const formRef = useRef<HTMLFormElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ao trocar de aba (visão), a URL muda por fora: os campos acompanham, menos o que está em foco.
  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    for (const el of Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement)[]) {
      if (!el.name || el === document.activeElement) continue;
      const v = params.get(el.name) ?? "";
      if (el instanceof HTMLInputElement && el.type === "checkbox") el.checked = v === el.value;
      else el.value = v;
    }
  }, [params]);

  function aplicar(form: HTMLFormElement) {
    const p = new URLSearchParams();
    for (const [k, v] of new FormData(form)) {
      const s = String(v).trim();
      if (s) p.set(k, s);
    }
    const qs = p.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  }

  return (
    <form
      ref={formRef}
      role="search"
      aria-label={label}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        aplicar(e.currentTarget);
      }}
      onChange={(e) => {
        const form = e.currentTarget;
        const alvo = e.target as unknown as HTMLInputElement;
        if (espera.current) clearTimeout(espera.current);
        if (alvo.type === "search" || alvo.type === "text") {
          espera.current = setTimeout(() => aplicar(form), 400);
        } else {
          aplicar(form);
        }
      }}
    >
      {children}
      {/* Para quem usa teclado e prefere confirmar: Enter aplica; o botão fica só para leitor de tela. */}
      <button type="submit" className="sr-only">Aplicar filtros</button>
    </form>
  );
}
