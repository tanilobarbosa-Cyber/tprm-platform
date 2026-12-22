"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Traz a mensagem para a vista quando ela aparece (UX-2b). Depois de gravar, a página volta
 * com a mesma rolagem; sem isto, o aviso de sucesso fica no topo e quem salvou lá embaixo
 * (ex.: Salvar pareceres) não vê o resultado. Quem usa passa key nova a cada render do
 * servidor, para rodar de novo após cada envio.
 */
export function IntoView({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: "center" });
  }, []);
  return <div ref={box}>{children}</div>;
}
