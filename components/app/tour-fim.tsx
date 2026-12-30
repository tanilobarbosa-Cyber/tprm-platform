"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { resultado, type Palpite, type TourCaso } from "@/lib/demo/tour";
import { LINKEDIN, REPO } from "@/lib/links";

const externo = { target: "_blank", rel: "noopener noreferrer" };
const CARTAO = "block h-full rounded-lg border p-4 hover:bg-accent";

/** Fim do tour: o palpite ao lado do cálculo e do comitê, e quatro caminhos. Nada é gravado no banco. */
export function TourFim({ caso, palpite, onClose }: { caso: TourCaso | null; palpite: Palpite | undefined; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const fechar = () => ref.current?.close();
  const novaAba = <span className="sr-only"> (abre em nova aba)</span>;
  const { titulo, linhas } = resultado(caso, palpite);
  const decisao = caso?.decisionId ? `/painel/fornecedores/${caso.vendorId}/decisoes/${caso.decisionId}` : "/painel/decisoes";
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="tour-fim-titulo"
      className="m-auto w-[min(48rem,calc(100vw-2rem))] rounded-xl border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60"
    >
      <div className="relative bg-brand-panel p-6 text-brand-panel-foreground sm:p-8">
        <button type="button" onClick={fechar} aria-label="Fechar" className="absolute right-3 top-3 rounded-md p-1.5 hover:bg-brand-panel-foreground/10">
          <X className="size-4" aria-hidden="true" />
        </button>
        <p className="text-sm font-semibold text-brand-accent">O resultado do caso Épsilon</p>
        <h2 id="tour-fim-titulo" className="mt-1 pr-6 text-2xl font-semibold tracking-tight">{titulo}</h2>
        {linhas.length > 0 && (
          <dl className="mt-5 grid gap-4 sm:grid-cols-3">
            {linhas.map((l) => (
              <div key={l.rotulo} className="border-t-2 border-brand-accent pt-2.5">
                <dt className="text-sm text-brand-panel-foreground/80">{l.rotulo}</dt>
                <dd className="mt-0.5 text-lg font-semibold">{l.valor}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="p-6 sm:p-8">
        <p>Não existe resposta certa. O que importa é que a decisão tem motivo, prazo e responsável, e um auditor consegue refazer o caminho.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          <li>
            <Link href="/painel/fornecedores" onClick={fechar} className={CARTAO}>
              <span className="block font-semibold">Explorar sozinho</span>
              <span className="block text-sm text-muted-foreground">Todas as telas, em modo leitura</span>
            </Link>
          </li>
          <li>
            <Link href={decisao} onClick={fechar} className={CARTAO}>
              <span className="block font-semibold">Rever a decisão</span>
              <span className="block text-sm text-muted-foreground">Quem decidiu, quando e por quê</span>
            </Link>
          </li>
          <li>
            <a href={REPO} {...externo} className={CARTAO}>
              <span className="block font-semibold">Como foi construído{novaAba}</span>
              <span className="block text-sm text-muted-foreground">Código e decisões de projeto no GitHub</span>
            </a>
          </li>
          <li>
            <a href={LINKEDIN} {...externo} className={`${CARTAO} border-primary`}>
              <span className="block font-semibold">Falar comigo{novaAba}</span>
              <span className="block text-sm text-muted-foreground">LinkedIn de Tanilo Barbosa</span>
            </a>
          </li>
        </ul>
        <p className="mt-4 text-sm text-muted-foreground">Para refazer, use &quot;Rever o tour&quot;, o botão com a bússola no topo da tela.</p>
      </div>
    </dialog>
  );
}
