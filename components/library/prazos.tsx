import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type Sla = { critico: number; alto: number; medio: number; baixo: number };

const LINHAS: { k: keyof Sla; label: string; cor: string; texto: string }[] = [
  { k: "critico", label: "Crítico", cor: "bg-risk-critico", texto: "text-risk-critico-text" },
  { k: "alto", label: "Alto", cor: "bg-risk-alto", texto: "text-risk-alto-text" },
  { k: "medio", label: "Moderado", cor: "bg-risk-moderado", texto: "text-risk-moderado-text" },
  { k: "baixo", label: "Baixo", cor: "bg-risk-baixo", texto: "text-risk-baixo-text" },
];

/**
 * Prazos de correção dos achados por severidade (página 33 do desenho).
 * O nível vai escrito ao lado da cor, para não depender só da cor (WCAG 1.4.1).
 */
export function PrazosLista({ sla, className }: { sla: Sla; className?: string }) {
  return (
    <dl className={cn("space-y-2 text-sm", className)}>
      {LINHAS.map((l) => (
        <div key={l.k} className="flex items-center justify-between gap-3">
          <dt className={cn("flex items-center gap-2 font-medium", l.texto)}>
            <span aria-hidden className={cn("inline-block size-2.5 rounded-sm", l.cor)} />
            {l.label}
          </dt>
          <dd className="font-semibold tabular-nums">{sla[l.k]} dias</dd>
        </div>
      ))}
    </dl>
  );
}

/** Aba "Prazos de correção": os mesmos números, com a regra de quando mudam. */
export function PrazosCorrecao({ sla }: { sla: Sla }) {
  return (
    <Card id="sla" className="grid scroll-mt-6 gap-6 p-5 lg:grid-cols-[1fr_20rem]">
      <div>
        <h2 className="font-semibold">Prazos de correção dos achados</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Quantos dias o fornecedor tem para corrigir um achado de cada nível. O prazo é calculado quando o achado é criado; uma
          mudança vale só para achados novos.
        </p>
        <p className="mt-3 text-xs text-muted-foreground">
          Os prazos fazem parte do modelo do scorecard: mudam só por uma versão aprovada pelo comitê, nunca por uma pessoa sozinha.
        </p>
      </div>
      <PrazosLista sla={sla} />
    </Card>
  );
}
