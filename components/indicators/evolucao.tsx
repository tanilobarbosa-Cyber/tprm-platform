import { cn } from "@/lib/utils";
import type { IndicatorGroup, IndicatorRow } from "@/lib/indicators/catalog";
import { lugarDoNumero, textoMedida, type Evolucao } from "@/lib/indicators/detalhe";
import { dia } from "@/lib/datas";

/** Cor do módulo só na última barra; as outras ficam neutras (página 31). Nunca indica gravidade. */
const COR: Record<IndicatorGroup, string> = { riscos: "bg-module-risk", privacidade: "bg-module-privacy", tprm: "bg-module-vendors" };

/** Barras de evolução contra a meta. O leitor de tela recebe a tabela com os mesmos números. */
export function GraficoEvolucao({ evolucao, unit, meta, grupo }: { evolucao: Evolucao; unit: IndicatorRow["unit"]; meta: number | null; grupo: IndicatorGroup }) {
  const b = evolucao.barras;
  // Percentual sempre de 0 a 100, para a altura da barra e da meta dizer a verdade.
  const topo = Math.max(...b.map((x) => x.valor), meta ?? 0, unit === "percentual" ? 100 : 0) || 1;
  const pct = (v: number) => `${(100 * v) / topo}%`;
  return (
    <figure>
      <div aria-hidden className="relative mt-8 h-44 border-b border-foreground/60">
        <div className="flex h-full items-end gap-1 sm:gap-2">
          {b.map((x, i) => {
            const ultima = i === b.length - 1;
            // Número só onde muda, na primeira e na última: o resto se lê pela altura.
            const mostra = i === 0 || ultima || (b[i - 1].valor !== x.valor && b.length <= 8);
            const texto = textoMedida(unit, x.valor);
            // Dentro da barra só quando ela é larga o bastante; a linha da meta nunca passa pelo número.
            const lugar = lugarDoNumero(x.valor, meta, topo, b.length <= 8 && texto.length <= 4);
            return (
              <div key={x.dia} className="relative flex h-full min-w-0 max-w-14 flex-1 items-end">
                <div className={cn("min-h-px w-full rounded-t", ultima ? COR[grupo] : "bg-muted-foreground/40")} style={{ height: pct(x.valor) }} />
                {mostra && (
                  <span
                    className={cn(
                      "absolute left-1/2 flex h-6 -translate-x-1/2 items-center text-xs font-semibold whitespace-nowrap tabular-nums sm:text-sm",
                      lugar.dentro && ultima ? "text-card" : "text-foreground",
                    )}
                    style={{ bottom: lugar.base }}
                  >
                    {texto}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {meta !== null && meta > 0 && <div className="absolute inset-x-0 border-t-2 border-dashed border-foreground/60" style={{ bottom: pct(meta) }} />}
      </div>
      <div aria-hidden className="mt-1.5 flex gap-1 text-xs text-muted-foreground sm:gap-2">
        {b.map((x, i) => (
          <span key={x.dia} className="flex min-w-0 max-w-14 flex-1 justify-center">
            <span className="whitespace-nowrap">{i === 0 || i === b.length - 1 || (b.length <= 8 && b.length > 2) || (i % 4 === 0 && i < b.length - 2) ? x.rotulo : ""}</span>
          </span>
        ))}
      </div>
      <figcaption className="mt-3 text-sm text-muted-foreground">
        {meta === null ? "Só acompanhamento, sem meta." : meta === 0 ? "A meta é a linha de baixo: 0." : `A linha tracejada é a meta: ${textoMedida(unit, meta)}${unit === "dias" ? " dias" : ""}.`}
      </figcaption>
      <table className="sr-only">
        <caption>Evolução do indicador</caption>
        <thead>
          <tr>
            <th scope="col">Data da medida</th>
            <th scope="col">Valor</th>
          </tr>
        </thead>
        <tbody>
          {b.map((x) => (
            <tr key={x.dia}>
              <td>{dia(x.dia)}</td>
              <td>{textoMedida(unit, x.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
