"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TOUR_EVENTO, type Palpite } from "@/lib/demo/tour";

/** Os botões do palpite na Início do visitante. As duas opções têm o mesmo peso, para não induzir. */
export function TourPalpite() {
  const escolher = (p: Palpite) => window.dispatchEvent(new CustomEvent<Palpite>(TOUR_EVENTO, { detail: p }));
  const cor = "h-11 bg-brand-panel-foreground px-5 text-base font-semibold text-brand-panel hover:bg-brand-panel-foreground/90";
  return (
    <>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button type="button" onClick={() => escolher("aprovaria")} className={cor}>Eu aprovaria</Button>
        <Button type="button" onClick={() => escolher("nao_aprovaria")} className={cor}>Eu não aprovaria</Button>
      </div>
      <p className="mt-3 text-sm text-brand-panel-foreground/80">É só um palpite: não aprova nem grava nada.</p>
      <p className="mt-4 text-sm">
        <Link href="/painel/fornecedores" className="inline-block min-h-6 underline underline-offset-4">Prefiro explorar sozinho</Link>
      </p>
    </>
  );
}
