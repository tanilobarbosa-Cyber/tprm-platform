"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";

/**
 * Minha conta > Aparência (UX-15b): claro, escuro ou igual ao sistema.
 * A escolha fica neste navegador (localStorage "tema"), como no GitHub e no Slack para o tema
 * do aparelho; não vai para o banco. O script de app/layout.tsx aplica antes de pintar a página.
 */
type Tema = "claro" | "escuro" | "sistema";

const OPCOES: { id: Tema; titulo: string; detalhe: string }[] = [
  { id: "sistema", titulo: "Igual ao sistema", detalhe: "Segue o claro ou escuro do seu computador ou celular" },
  { id: "claro", titulo: "Claro", detalhe: "Fundo claro sempre" },
  { id: "escuro", titulo: "Escuro", detalhe: "Fundo escuro sempre" },
];

export function aplicarTema(tema: Tema) {
  const escuro = tema === "escuro" || (tema === "sistema" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.tema = escuro ? "escuro" : "claro";
}

export function Aparencia() {
  const [tema, setTema] = useState<Tema>("sistema");
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    const t = localStorage.getItem("tema");
    // Leitura do navegador só depois de montar (o servidor não sabe a escolha).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t === "claro" || t === "escuro") setTema(t);
  }, []);

  function escolher(t: Tema) {
    setTema(t);
    if (t === "sistema") localStorage.removeItem("tema");
    else localStorage.setItem("tema", t);
    aplicarTema(t);
    setSalvo(true);
  }

  return (
    <Card className="p-5">
      <fieldset>
        <legend className="text-lg font-semibold">Tema</legend>
        <p className="mt-1 text-sm text-muted-foreground">Vale neste navegador. Muda na hora, sem salvar.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {OPCOES.map((o) => (
            <label
              key={o.id}
              className="flex cursor-pointer items-start gap-3 rounded-md border p-4 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
            >
              <input
                type="radio"
                name="tema"
                value={o.id}
                checked={tema === o.id}
                onChange={() => escolher(o.id)}
                className="mt-1 size-4 accent-primary"
              />
              <span>
                <span className="block text-sm font-semibold">{o.titulo}</span>
                <span className="block text-xs text-muted-foreground">{o.detalhe}</span>
              </span>
            </label>
          ))}
        </div>
        <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">
          {salvo ? `Tema "${OPCOES.find((o) => o.id === tema)?.titulo}" aplicado.` : ""}
        </p>
      </fieldset>
    </Card>
  );
}
