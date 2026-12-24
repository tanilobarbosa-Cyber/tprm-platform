"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Sol e lua no topo: troca entre claro e escuro neste navegador (mesma chave de Minha conta > Aparência). */
export function TemaBotao() {
  const trocar = () => {
    const novo = document.documentElement.dataset.tema === "escuro" ? "claro" : "escuro";
    document.documentElement.dataset.tema = novo;
    try {
      window.localStorage.setItem("tema", novo);
    } catch {
      /* sem localStorage, vale só nesta página */
    }
  };
  // O ícone sai do CSS (variante dark): o servidor não sabe o tema, e assim nada pisca.
  return (
    <Button type="button" variant="ghost" size="sm" onClick={trocar} className="hidden sm:inline-flex">
      <Moon className="size-4 dark:hidden" aria-hidden="true" />
      <Sun className="hidden size-4 dark:block" aria-hidden="true" />
      <span className="sr-only dark:hidden">Usar tema escuro</span>
      <span className="sr-only hidden dark:inline">Usar tema claro</span>
    </Button>
  );
}
