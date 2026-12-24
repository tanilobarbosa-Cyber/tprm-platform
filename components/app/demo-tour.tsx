"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { TourFim } from "@/components/app/tour-fim";
import { TourLinha } from "@/components/app/tour-linha";
import { Button } from "@/components/ui/button";
import { TOUR_EVENTO, TOUR_STORAGE_KEY, isPalpite, parseTourState, type Palpite, type TourCaso, type TourState, type TourStep } from "@/lib/demo/tour";

const TOPO = 64; // altura do cabeçalho fixo (h-16)

/**
 * Tour do visitante. Só leitura: palpite e passo ficam no localStorage do navegador, nunca no banco.
 * Nunca abre sozinho: começa pelo palpite na Início (evento TOUR_EVENTO) ou por "Rever o tour".
 * A explicação fica numa barra no rodapé, e a página ganha espaço embaixo do tamanho dela, para nada
 * ficar escondido (WCAG 2.4.11). Não é modal: a tela segue livre para explorar. Esc ou "Sair" encerram.
 */
export function DemoTour({ steps, caso, visitante }: { steps: TourStep[]; caso: TourCaso | null; visitante: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<TourState | null>(null);
  const [fim, setFim] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const barraRef = useRef<HTMLElement>(null);

  const save = useCallback((s: TourState) => {
    setState(s);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* private mode: the tour still works for this page view */
    }
  }, []);

  useEffect(() => {
    let saved: TourState | null = null;
    try {
      saved = parseTourState(window.localStorage.getItem(TOUR_STORAGE_KEY), steps.length);
    } catch {
      saved = null;
    }
    // Leitura do navegador só depois de montar (o servidor não conhece o localStorage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(saved);
  }, [steps.length]);

  const go = useCallback(
    (i: number, palpite?: Palpite) => {
      save({ status: "active", step: i, ...(palpite ? { palpite } : {}) });
      if (steps[i].path !== pathname) router.push(steps[i].path);
    },
    [pathname, router, save, steps],
  );

  // A Início avisa o palpite por um evento do navegador.
  useEffect(() => {
    const comecar = (e: Event) => {
      const p = (e as CustomEvent<unknown>).detail;
      setFim(false);
      go(0, isPalpite(p) ? p : undefined);
    };
    window.addEventListener(TOUR_EVENTO, comecar);
    return () => window.removeEventListener(TOUR_EVENTO, comecar);
  }, [go]);

  const step = state?.status === "active" ? steps[state.step] : undefined;
  const onStepPage = !!step && pathname === step.path;
  const palpite = state?.palpite;

  const finish = useCallback(() => save({ status: "done", step: 0, ...(palpite ? { palpite } : {}) }), [palpite, save]);

  // Espaço no fim da página do tamanho da barra: dá para rolar até a última linha.
  useEffect(() => {
    const barra = barraRef.current;
    if (!onStepPage || !barra) return;
    const root = document.documentElement;
    const medir = () => root.style.setProperty("--tour-barra", `${barra.offsetHeight}px`);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(barra);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--tour-barra");
    };
  }, [onStepPage]);

  // Destaca o ponto da história e o põe na área livre, entre o cabeçalho e a barra.
  useEffect(() => {
    if (!onStepPage || !step) return;
    const el = document.querySelector<HTMLElement>(step.target);
    if (el) {
      el.setAttribute("data-tour-active", "");
      const livre = window.innerHeight - TOPO - (barraRef.current?.offsetHeight ?? 0);
      const r = el.getBoundingClientRect();
      const folga = Math.max(24, (livre - r.height) / 2);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: Math.max(0, window.scrollY + r.top - TOPO - folga), behavior: reduce ? "auto" : "smooth" });
    }
    titleRef.current?.focus({ preventScroll: true });
    return () => el?.removeAttribute("data-tour-active");
  }, [onStepPage, step]);

  useEffect(() => {
    if (!onStepPage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStepPage, finish]);

  // O visitante recomeça pela pergunta da Início; o admin não tem essa Início e vai à primeira parada.
  const restart = () => {
    setFim(false);
    if (!visitante) return go(0);
    finish();
    router.push("/painel");
  };
  const concluir = () => {
    finish();
    setFim(true);
  };

  const trigger = (
    <Button type="button" variant="ghost" size="sm" onClick={restart} className="gap-1.5" aria-label="Rever o tour da demo">
      <Compass className="size-4" aria-hidden="true" />
      <span className="hidden lg:inline">Rever o tour</span>
    </Button>
  );

  if (!step || !state)
    return (
      <>
        {trigger}
        {fim && <TourFim caso={caso} palpite={palpite} onClose={() => setFim(false)} />}
      </>
    );

  // Tour aberto, mas a pessoa foi a outra tela: oferece voltar, sem cobrir a página.
  if (!onStepPage) {
    return (
      <>
        {trigger}
        {createPortal(
          <div role="region" aria-label="Tour em pausa" className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm shadow-lg print:hidden">
            <Compass className="size-4 text-primary" aria-hidden="true" />
            <span>
              Tour: parada {state.step + 1} de {steps.length}
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={() => go(state.step, palpite)}>
              Continuar
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={finish} aria-label="Encerrar o tour">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>,
          document.body,
        )}
      </>
    );
  }

  const i = state.step;
  const last = i === steps.length - 1;
  const claro = "border-brand-panel-foreground/40 bg-transparent text-brand-panel-foreground hover:bg-brand-panel-foreground/10 hover:text-brand-panel-foreground";
  return (
    <>
      {trigger}
      {createPortal(
        <section
          ref={barraRef}
          aria-labelledby="tour-title"
          aria-describedby="tour-body"
          className="fixed inset-x-0 bottom-0 z-50 grid items-center gap-x-8 gap-y-3 border-t-2 border-brand-accent bg-brand-panel px-4 py-4 text-brand-panel-foreground shadow-2xl print:hidden sm:px-8 md:left-72 lg:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_22rem_auto]"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-brand-accent" aria-live="polite">
              Parada {i + 1} de {steps.length}
              <span className="xl:sr-only">, {step.modulo}</span>
            </p>
            <h2 id="tour-title" ref={titleRef} tabIndex={-1} className="mt-0.5 text-lg font-semibold outline-none">
              {step.title}
            </h2>
            <p id="tour-body" className="mt-1 max-w-[62ch] text-sm leading-relaxed text-brand-panel-foreground/80">
              {step.body}
            </p>
          </div>
          <TourLinha atual={step.modulo} className="hidden xl:flex" />
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={finish} className={claro}>
              Sair
            </Button>
            {i > 0 && (
              <Button type="button" variant="outline" size="sm" onClick={() => go(i - 1, palpite)} className={claro}>
                <ArrowLeft className="size-4" aria-hidden="true" /> Voltar
              </Button>
            )}
            <Button type="button" size="sm" onClick={last ? concluir : () => go(i + 1, palpite)} className="bg-brand-accent text-brand-panel hover:bg-brand-accent/90">
              {last ? "Ver o resultado" : "Próximo"} {!last && <ArrowRight className="size-4" aria-hidden="true" />}
            </Button>
          </div>
        </section>,
        document.body,
      )}
    </>
  );
}
