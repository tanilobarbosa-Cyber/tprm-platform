"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { TourFim } from "@/components/app/tour-fim";
import { Button } from "@/components/ui/button";
import { TOUR_STORAGE_KEY, parseTourState, type TourState, type TourStep } from "@/lib/demo/tour";

/**
 * Tour guiado da demo. Só leitura: o estado ("já vi", passo atual) fica no localStorage do
 * navegador e nunca vai para o banco. Abre sozinho no primeiro acesso do visitante (autoStart);
 * "Rever o tour" no topo recomeça do passo 1. O balão não é modal: quem lê pode explorar a tela;
 * Esc ou "Pular" encerram, e "Concluir" abre o fim da visita (tour-fim.tsx). Sem biblioteca de terceiros nem script externo (CSP inalterada).
 */
export function DemoTour({ steps, autoStart }: { steps: TourStep[]; autoStart: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<TourState | null>(null);
  const [ready, setReady] = useState(false);
  const [fim, setFim] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const save = useCallback((s: TourState) => {
    setState(s);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* private mode: the tour still works for this page view */
    }
  }, []);

  // Load once. First visit of a visitor on the overview starts the tour.
  useEffect(() => {
    let saved: TourState | null = null;
    try {
      saved = parseTourState(window.localStorage.getItem(TOUR_STORAGE_KEY), steps.length);
    } catch {
      saved = null;
    }
    if (!saved && autoStart && pathname === steps[0]?.path) saved = { status: "active", step: 0 };
    setState(saved);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = state?.status === "active" ? steps[state.step] : undefined;
  const onStepPage = !!step && pathname === step.path;

  // Highlight the step's element and move focus into the card.
  useEffect(() => {
    if (!onStepPage || !step) return;
    const el = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    if (el) {
      el.setAttribute("data-tour-active", "");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
    titleRef.current?.focus();
    return () => el?.removeAttribute("data-tour-active");
  }, [onStepPage, step]);

  const finish = useCallback(() => save({ status: "done", step: 0 }), [save]);

  const go = useCallback(
    (i: number) => {
      save({ status: "active", step: i });
      if (steps[i].path !== pathname) router.push(steps[i].href);
    },
    [pathname, router, save, steps],
  );

  useEffect(() => {
    if (!onStepPage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStepPage, finish]);

  const restart = () => {
    setFim(false);
    go(0);
  };
  // Só quem chega ao último passo vê "Você viu o ciclo inteiro"; quem pula sai direto (página 51).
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

  if (!ready || !state || state.status === "done" || !step)
    return (
      <>
        {trigger}
        {fim && <TourFim onClose={() => setFim(false)} />}
      </>
    );

  // Active tour, but the person navigated elsewhere: offer to resume instead of covering the page.
  if (!onStepPage) {
    return (
      <>
        {trigger}
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm shadow-lg">
          <Compass className="size-4 text-primary" aria-hidden="true" />
          <span>
            Tour: passo {state.step + 1} de {steps.length}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => go(state.step)}>
            Continuar
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={finish} aria-label="Encerrar o tour">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </>
    );
  }

  const i = state.step;
  const last = i === steps.length - 1;
  return (
    <>
      {trigger}
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        className="fixed inset-x-3 bottom-3 z-50 rounded-xl border bg-card p-5 text-card-foreground shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[28rem]"
      >
        <button
          type="button"
          onClick={finish}
          className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label="Fechar o tour"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <p className="mb-1 text-xs font-medium text-primary-text" aria-live="polite">
          Tour, passo {i + 1} de {steps.length}
        </p>
        <h2 id="tour-title" ref={titleRef} tabIndex={-1} className="pr-6 text-lg font-semibold outline-none">
          {step.title}
        </h2>
        <p id="tour-body" className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {step.body}
        </p>
        <div className="mt-4 flex gap-1.5" aria-hidden="true">
          {steps.map((s, k) => (
            <span key={s.id} className={`h-1 w-10 rounded-full ${k <= i ? "bg-primary" : "bg-muted-foreground/30"}`} />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <div className="flex gap-2">
            {i === 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={finish}>
                Pular
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={() => go(i - 1)}>
                <ArrowLeft className="size-4" aria-hidden="true" /> Voltar
              </Button>
            )}
            {last ? (
              <Button type="button" size="sm" onClick={concluir}>
                Concluir
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={() => go(i + 1)}>
                Próximo <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
