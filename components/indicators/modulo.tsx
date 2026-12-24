import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { bySeverity, formatValue, isMeasured, isOff, type IndicatorGroup, type IndicatorRow } from "@/lib/indicators/catalog";
import { NO_NUCLEO, metaCurta, nomeTela, textoCriticos } from "@/lib/indicators/tela";

/** Cor de módulo só identifica o módulo; nunca nível de risco (app/globals.css). */
const MODULO: Record<IndicatorGroup, { nome: string; tag: string; borda: string }> = {
  riscos: { nome: "Riscos", tag: "bg-module-risk/10 text-module-risk", borda: "border-t-module-risk" },
  privacidade: { nome: "Privacidade", tag: "bg-module-privacy/10 text-module-privacy", borda: "border-t-module-privacy" },
  tprm: { nome: "Terceiros", tag: "bg-module-vendors/10 text-module-vendors", borda: "border-t-module-vendors" },
};

export function ModuloTag({ grupo }: { grupo: IndicatorGroup }) {
  return <span className={cn("whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium", MODULO[grupo].tag)}>{MODULO[grupo].nome}</span>;
}

/** Cartão do módulo abaixo do núcleo: quanto do risco é dele e os 3 indicadores mais graves fora da meta. */
export function CartaoModulo({
  grupo,
  titulo,
  rows,
  nucleo,
  erro,
}: {
  grupo: "privacidade" | "tprm";
  titulo: string;
  rows: IndicatorRow[];
  nucleo: { forte: string; resto: string } | null;
  erro: boolean;
}) {
  const medidos = rows.filter(isMeasured);
  const fora = medidos.filter(isOff).sort(bySeverity);
  const lista = fora.filter((r) => !NO_NUCLEO.includes(r.code)).slice(0, 3);
  return (
    <Card className={cn("flex min-w-0 flex-col border-t-4 p-5", MODULO[grupo].borda)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{titulo}</h2>
        {!erro && (
          <p className="text-sm text-muted-foreground">
            <span className="text-xl font-semibold tabular-nums text-foreground">{fora.length}</span> de {medidos.length} fora da meta
          </p>
        )}
      </div>
      {erro ? (
        <p role="alert" className="mt-3 text-sm">Não foi possível calcular agora. Recarregue a página.</p>
      ) : (
        <>
          {nucleo && (
            <p className="mt-3 rounded-md bg-muted px-3 py-2 text-sm">
              No núcleo: <strong>{nucleo.forte}</strong> {nucleo.resto}
            </p>
          )}
          {lista.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nenhum outro indicador fora da meta.</p>
          ) : (
            <ul className="mt-1 divide-y border-b">
              {lista.map((r) => {
                const v = formatValue(r);
                const sub = v.sub ?? textoCriticos(r);
                return (
                  <li key={r.code} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <Link href={`/painel/indicadores/${r.code}`} className="font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                        {nomeTela(r)}
                      </Link>
                      <p className="text-xs text-muted-foreground">{metaCurta(r)}</p>
                    </div>
                    <p className="shrink-0 text-right">
                      <span className={cn("block text-2xl font-semibold leading-tight tabular-nums", r.status === "vermelho" ? "text-destructive" : "text-warning-text")}>
                        {v.main}
                      </span>
                      {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {/* Só a âncora: as Abas abrem a aba que contém o elemento e rolam até ela. */}
          <a href={`#painel-${grupo}`} className="mt-auto self-start pt-4 text-sm font-semibold text-primary-text underline underline-offset-4">
            Ver os {rows.length} indicadores de {MODULO[grupo].nome}
          </a>
        </>
      )}
    </Card>
  );
}
