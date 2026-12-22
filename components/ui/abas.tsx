"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/**
 * Abas de verdade (UX-7, item 16; padrão de abas do WAI-ARIA APG, ativação manual pelo teclado).
 *
 * - Cada aba é um link "?aba=x": sem JavaScript continua funcionando (recarrega a página na aba).
 * - Com JavaScript, troca na hora e grava "?aba=" no endereço sem recarregar, para o voltar e o link copiado.
 * - Link antigo com âncora (#plano, #riscos, e-mails e avisos já enviados) abre a aba que tem o
 *   elemento com aquele id e rola até ele. Nenhum endereço que já existe deixa de funcionar.
 * - Setas esquerda e direita, Home e End movem o foco entre as abas (WAI-ARIA).
 *
 * O conteúdo de todas as abas vem do servidor; a aba fechada fica com `hidden`.
 */
export type Aba = { id: string; label: string; count?: number };

/**
 * `paineis`: o conteúdo de cada aba, pelo id (vem pronto do servidor).
 * `ancoras`: aba de cada âncora antiga, para quando o bloco não existe agora (ex.: #quedas sem pedido pendente).
 */
export function Abas({
  abas,
  inicial,
  label,
  paineis,
  ancoras = {},
}: {
  abas: Aba[];
  inicial: string;
  label: string;
  paineis: Record<string, ReactNode>;
  ancoras?: Record<string, string>;
}) {
  const [ativa, setAtiva] = useState(abas.some((a) => a.id === inicial) ? inicial : abas[0].id);
  const botoes = useRef<(HTMLAnchorElement | null)[]>([]);

  const abrir = useCallback((id: string, gravar = true) => {
    setAtiva(id);
    if (gravar) {
      const url = new URL(window.location.href);
      url.searchParams.set("aba", id);
      url.hash = "";
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);

  // Âncora no endereço: abre a aba que contém o elemento e rola até ele.
  useEffect(() => {
    const seguirAncora = () => {
      const alvo = decodeURIComponent(window.location.hash.slice(1));
      if (!alvo) return;
      const el = document.getElementById(alvo);
      const painel = el?.closest<HTMLElement>("[data-aba-painel]");
      const id = painel?.dataset.abaPainel ?? ancoras[alvo];
      if (!id || !abas.some((a) => a.id === id)) return;
      setAtiva(id);
      if (el) requestAnimationFrame(() => el.scrollIntoView({ block: "start" }));
    };
    seguirAncora();
    window.addEventListener("hashchange", seguirAncora);
    return () => window.removeEventListener("hashchange", seguirAncora);
    // Só na montagem: os props vêm do servidor e não mudam enquanto a página está aberta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const teclado = (e: KeyboardEvent<HTMLAnchorElement>, i: number) => {
    const n = abas.length;
    const ir = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (ir === undefined) return;
    e.preventDefault();
    botoes.current[ir]?.focus();
  };

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto overflow-y-hidden border-b text-sm">
        {abas.map((a, i) => {
          const sel = a.id === ativa;
          return (
            <a
              key={a.id}
              ref={(el) => {
                botoes.current[i] = el;
              }}
              id={`aba-${a.id}`}
              role="tab"
              href={`?aba=${a.id}`}
              aria-selected={sel}
              aria-controls={`painel-${a.id}`}
              tabIndex={sel ? 0 : -1}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                abrir(a.id);
              }}
              onKeyDown={(e) => teclado(e, i)}
              className={
                "-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2.5 font-medium " +
                (sel ? "border-primary text-primary-text" : "border-transparent text-muted-foreground hover:text-foreground")
              }
            >
              {a.label}
              {a.count != null && <span className="tabular-nums"> ({a.count.toLocaleString("pt-BR")})</span>}
            </a>
          );
        })}
      </div>
      {abas.map((a) => (
        <div
          key={a.id}
          id={`painel-${a.id}`}
          role="tabpanel"
          aria-labelledby={`aba-${a.id}`}
          data-aba-painel={a.id}
          hidden={a.id !== ativa}
          tabIndex={0}
          className="space-y-6 pt-6 outline-none"
        >
          {paineis[a.id]}
        </div>
      ))}
    </div>
  );
}
