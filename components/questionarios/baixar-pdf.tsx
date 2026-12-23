"use client";

import { Button } from "@/components/ui/button";

/** "Baixar em PDF" (página 20): impressão do navegador, "Salvar como PDF". O menu e o topo não saem na folha. */
export function BaixarPdf() {
  return (
    <Button type="button" variant="outline" onClick={() => {
        document.querySelectorAll("details").forEach((d) => (d.open = true));
        window.print();
      }} className="print:hidden">
      Baixar em PDF
    </Button>
  );
}
