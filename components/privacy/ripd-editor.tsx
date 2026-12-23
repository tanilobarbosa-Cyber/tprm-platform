"use client";

import { useState, type ReactNode } from "react";
import { RipdCriteriaFields } from "@/components/privacy/ripd-criteria";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { explicacao, type Criterios } from "@/lib/privacy/ripd-lista";

type ServerAction = (fd: FormData) => Promise<void>;
const CHAVES = [
  "g_large_scale",
  "g_significant_effect",
  "s_new_technology",
  "s_public_monitoring",
  "s_automated_decision",
  "s_sensitive_or_vulnerable",
] as const;

/**
 * Triagem em rascunho (página 24/25 do desenho): critérios à esquerda e o resultado ao lado,
 * recalculado a cada marcação com a mesma conta da coluna gerada da 037. Quem grava e decide o
 * resultado continua sendo o banco; aqui é só a prévia.
 */
export function RipdEditor({
  action,
  values,
  podeEditar,
  extra,
  leitura,
}: {
  action: ServerAction;
  values: Criterios & { justification: string };
  podeEditar: boolean;
  /** Parecer do Encarregado, mostrado abaixo do resultado quando o papel conclui. */
  extra?: ReactNode;
  /** Critérios só para ler, para quem não edita o rascunho. */
  leitura?: ReactNode;
}) {
  const [c, setC] = useState<Criterios>(values);
  const r = explicacao(c);
  const ler = (f: HTMLFormElement) =>
    setC(Object.fromEntries(CHAVES.map((k) => [k, (f.elements.namedItem(k) as HTMLInputElement | null)?.checked ?? false])) as Criterios);

  const quadro = (
    <Card className="space-y-4 p-5" aria-labelledby="resultado">
      <div aria-live="polite">
        <p className="text-xs text-muted-foreground">Resultado{podeEditar ? " (prévia)" : ""}</p>
        <h2 id="resultado" className="text-2xl font-semibold">
          {r.titulo}
        </h2>
        <p className="mt-2 text-sm">{r.texto}</p>
      </div>
      <div className="border-t pt-4">
        <h3 className="text-sm font-medium">O que acontece agora</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
          {r.passos.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
      </div>
      {extra}
    </Card>
  );

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
      {podeEditar ? (
        <ActionForm action={action} onChange={(e) => ler(e.currentTarget)}>
          <Card className="space-y-4 p-5">
            <RipdCriteriaFields values={values} />
            <div className="flex justify-end border-t pt-4">
              <Button type="submit" variant="outline">
                Salvar rascunho
              </Button>
            </div>
          </Card>
        </ActionForm>
      ) : (
        leitura
      )}
      {quadro}
    </div>
  );
}
