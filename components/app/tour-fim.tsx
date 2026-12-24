"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { LINKEDIN, REPO } from "@/lib/links";

const externo = { target: "_blank", rel: "noopener noreferrer" };
const CARTAO = "block rounded-lg border p-4 hover:bg-accent";

/** Fim da visita (página 51 do desenho, UX-17i2): quatro caminhos claros. Nada é gravado no banco. */
export function TourFim({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const novaAba = <span className="sr-only"> (abre em nova aba)</span>;
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="tour-fim-titulo"
      className="m-auto w-[min(42rem,calc(100vw-2rem))] rounded-xl border bg-card p-6 text-card-foreground shadow-2xl backdrop:bg-black/60 sm:p-8"
    >
      <button type="button" onClick={() => ref.current?.close()} aria-label="Fechar" className="absolute right-3 top-3 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
        <X className="size-4" aria-hidden="true" />
      </button>
      <p className="text-sm font-medium text-primary-text">Tour concluído</p>
      <h2 id="tour-fim-titulo" className="mt-2 text-2xl font-semibold tracking-tight">Você viu o ciclo inteiro</h2>
      <p className="mt-2 text-sm">Do fornecedor crítico ao risco encerrado com prova.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        <li>
          <Link href="/painel/fornecedores" onClick={() => ref.current?.close()} className={CARTAO}>
            <span className="block font-semibold">Explorar sozinho</span>
            <span className="block text-sm text-muted-foreground">Fornecedores, riscos e privacidade</span>
          </Link>
        </li>
        <li>
          <a href={REPO} {...externo} className={CARTAO}>
            <span className="block font-semibold">Ver o código{novaAba}</span>
            <span className="block text-sm text-muted-foreground">Repositório aberto no GitHub</span>
          </a>
        </li>
        <li>
          <a href={`${REPO}/blob/main/SPEC.md`} {...externo} className={CARTAO}>
            <span className="block font-semibold">Como foi construído{novaAba}</span>
            <span className="block text-sm text-muted-foreground">Segurança e decisões de projeto</span>
          </a>
        </li>
        <li>
          <a href={LINKEDIN} {...externo} className={`${CARTAO} border-primary`}>
            <span className="block font-semibold">Falar comigo{novaAba}</span>
            <span className="block text-sm text-muted-foreground">LinkedIn de Tanilo Barbosa</span>
          </a>
        </li>
      </ul>
      <p className="mt-4 text-sm text-muted-foreground">Para refazer, use &quot;Rever o tour&quot; no topo da tela.</p>
    </dialog>
  );
}
