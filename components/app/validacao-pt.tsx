"use client";

import { useEffect } from "react";
import { mensagemDoCampo } from "@/lib/ui/validacao";

type Campo = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const ehCampo = (el: EventTarget | null): el is Campo =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;

/**
 * Avisos de campo em português no app inteiro (UX-17e). Montado uma vez no layout raiz.
 *
 * - "invalid" (o navegador barrou o envio): troca o aviso padrão pela mensagem em português,
 *   conforme o motivo (obrigatório, tamanho, e-mail, formato). `data-aviso` no campo dá a mensagem própria.
 * - "input"/"change": limpa a mensagem, para o navegador conferir o valor de novo.
 * - clique em botão de enviar: limpa as mensagens do formulário antes da conferência, para um campo
 *   preenchido sem digitação (rascunho, autopreenchimento) não ficar barrado pela mensagem antiga.
 * Não muda nenhuma regra: só o texto do aviso que o navegador já mostraria.
 */
export function ValidacaoPt() {
  useEffect(() => {
    const aoInvalidar = (e: Event) => {
      const el = e.target;
      if (!ehCampo(el)) return;
      el.setCustomValidity("");
      if (el.validity.valid) return;
      const input = el instanceof HTMLInputElement ? el : null;
      el.setCustomValidity(
        mensagemDoCampo(el.validity, {
          type: input?.type,
          minLength: "minLength" in el ? el.minLength : undefined,
          maxLength: "maxLength" in el ? el.maxLength : undefined,
          min: input?.min,
          max: input?.max,
          aviso: el.dataset.aviso,
          escolha: el instanceof HTMLSelectElement || input?.type === "radio" || input?.type === "checkbox",
        }),
      );
    };
    const limpar = (e: Event) => {
      if (ehCampo(e.target)) e.target.setCustomValidity("");
    };
    const antesDeEnviar = (e: Event) => {
      const botao = (e.target as Element | null)?.closest?.('button[type="submit"], button:not([type]), input[type="submit"]');
      const form = (botao as HTMLButtonElement | null)?.form;
      if (!form) return;
      for (const el of Array.from(form.elements)) if (ehCampo(el)) el.setCustomValidity("");
    };
    document.addEventListener("invalid", aoInvalidar, true);
    document.addEventListener("input", limpar, true);
    document.addEventListener("change", limpar, true);
    document.addEventListener("click", antesDeEnviar, true);
    return () => {
      document.removeEventListener("invalid", aoInvalidar, true);
      document.removeEventListener("input", limpar, true);
      document.removeEventListener("change", limpar, true);
      document.removeEventListener("click", antesDeEnviar, true);
    };
  }, []);
  return null;
}
