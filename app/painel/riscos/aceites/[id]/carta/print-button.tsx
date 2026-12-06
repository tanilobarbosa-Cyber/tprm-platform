"use client";

import { Button } from "@/components/ui/button";

/** Browser print: "Salvar como PDF" gives the PDF evidence. */
export function PrintButton() {
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => window.print()} className="print:hidden">
      Imprimir ou salvar em PDF
    </Button>
  );
}
