"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * Painel do sino que fecha como um menu (UX-3b): ao clicar fora, com Esc (o foco volta ao sino),
 * ao escolher um aviso e ao trocar de página. Sem JavaScript continua um <details> comum.
 * UX-14b (081): ao abrir, os avisos passam a "vistos" (onSeen) e o número some na hora (data-visto).
 */
export function BellPanel({ children, temNovo, onSeen }: { children: ReactNode; temNovo: boolean; onSeen: () => Promise<void> }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [visto, setVisto] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (ref.current) ref.current.open = false;
    setVisto(false); // a página nova já traz o número atualizado do banco
  }, [pathname]);

  useEffect(() => {
    const close = (focus: boolean) => {
      const el = ref.current;
      if (!el?.open) return;
      el.open = false;
      if (focus) el.querySelector("summary")?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <details
      ref={ref}
      className="group relative"
      data-visto={visto || undefined}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && temNovo && !visto) {
          setVisto(true);
          void onSeen();
        }
      }}
      onSubmit={() => {
        if (ref.current) ref.current.open = false;
      }}
    >
      {children}
    </details>
  );
}
