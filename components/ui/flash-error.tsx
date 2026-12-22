"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { FLASH_ERROR_COOKIE } from "@/lib/flash-cookie";

/**
 * Mostra uma vez a mensagem de erro gravada pela ação do servidor (lib/flash.ts) e apaga
 * o cookie. Nunca lê a URL. Quem usa passa key diferente a cada render do servidor, para
 * remontar e ler de novo depois de cada envio.
 */
export function FlashError({
  prefix,
  className,
}: { prefix?: string; className?: string } = {}) {
  const [message, setMessage] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raw = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${FLASH_ERROR_COOKIE}=`))
      ?.slice(FLASH_ERROR_COOKIE.length + 1);
    if (!raw) return;
    document.cookie = `${FLASH_ERROR_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
    try {
      setMessage(decodeURIComponent(raw).slice(0, 300));
    } catch {
      setMessage(null);
    }
  }, []);
  // Como o resumo de erro do GOV.UK: a mensagem recebe o foco e entra na vista, mesmo
  // quando o formulário fica no fim da página (ex.: Salvar pareceres).
  useEffect(() => {
    if (!message || !box.current) return;
    box.current.focus({ preventScroll: true });
    box.current.scrollIntoView({ block: "center" });
  }, [message]);
  if (!message) return null;
  // "Pergunta N: ..." (pareceres em lote) vira link para a linha, como o resumo de erro do GOV.UK.
  const q = /^Pergunta (\d{1,3}):/.exec(message);
  return (
    <div ref={box} tabIndex={-1} className="outline-none">
      <Alert variant="destructive" role="alert" className={className}>
        <CircleAlert aria-hidden="true" />
        <span>
          {prefix}
          {q ? (
            <>
              <a href={`#q${q[1]}`} className="font-medium underline">
                Pergunta {q[1]}
              </a>
              {message.slice(q[0].length - 1)}
            </>
          ) : (
            message
          )}
        </span>
      </Alert>
    </div>
  );
}
