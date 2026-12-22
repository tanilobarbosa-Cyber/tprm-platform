"use client";

import { useEffect, useState } from "react";
import { CircleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { FLASH_ERROR_COOKIE } from "@/lib/flash-cookie";

/**
 * Mostra uma vez a mensagem de erro gravada pela ação do servidor (lib/flash.ts) e apaga
 * o cookie. Nunca lê a URL. Quem usa passa key diferente a cada render do servidor, para
 * remontar e ler de novo depois de cada envio.
 */
export function FlashError({ prefix, className }: { prefix?: string; className?: string } = {}) {
  const [message, setMessage] = useState<string | null>(null);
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
  if (!message) return null;
  return (
    <Alert variant="destructive" role="alert" className={className}>
      <CircleAlert aria-hidden="true" />
      <span>
        {prefix}
        {message}
      </span>
    </Alert>
  );
}
