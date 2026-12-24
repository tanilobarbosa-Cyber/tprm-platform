import Link from "next/link";
import { LinhaCenterline } from "@/components/marca/linha";
import { Card } from "@/components/ui/card";
import { dia, hora, hojeISO } from "@/lib/datas";
import type { Acontecimento } from "@/lib/inicio/visitante";
import { plural } from "@/lib/plural";

export type NumerosVisitante = { fornecedores: number; criticos: number; riscos: number; acima: number; foraDaMeta: number | null };

/** Início do visitante da demo (página 50 do desenho, UX-17i2): os três pontos da linha levam às telas. */
export function InicioVisitante({ name, n, ultimos }: { name: string; n: NumerosVisitante; ultimos: Acontecimento[] }) {
  const pontos = [
    { href: "/painel/fornecedores", titulo: "Terceiros", texto: `${plural(n.fornecedores, "fornecedor", "fornecedores")}, ${plural(n.criticos, "crítico", "críticos")}` },
    { href: "/painel/riscos", titulo: "Riscos e privacidade", texto: `${plural(n.riscos, "risco", "riscos")}, ${n.acima} acima do limite` },
    { href: "/painel/indicadores", titulo: "Indicadores", texto: n.foraDaMeta === null ? "Metas e tendência" : `${n.foraDaMeta} fora da meta` },
  ];
  const hoje = dia(hojeISO());
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Olá, {name}</h1>

      <section data-tour="modulos" aria-label="Os três módulos" className="rounded-xl border bg-brand-panel p-6 text-brand-panel-foreground">
        <LinhaCenterline />
        <ul className="mt-4 grid gap-3 text-center text-sm sm:grid-cols-3">
          {pontos.map((p) => (
            <li key={p.href}>
              <Link href={p.href} className="inline-block min-h-6 font-semibold underline underline-offset-4">{p.titulo}</Link>
              <p className="mt-1 text-brand-panel-foreground/75">{p.texto}</p>
            </li>
          ))}
        </ul>
      </section>

      <Card className="p-5 lg:max-w-2xl">
        <h2 className="text-lg font-semibold">O que aconteceu por último</h2>
        {ultimos.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nenhum acontecimento registrado ainda.</p>
        ) : (
          <ul className="mt-3 divide-y border-t text-sm">
            {ultimos.map((u) => (
              <li key={u.key} className="flex flex-wrap gap-x-3 py-2.5">
                <time dateTime={u.em} className="w-20 shrink-0 text-muted-foreground">{dia(u.em) === hoje ? hora(u.em) : dia(u.em)}</time>
                <span className="min-w-0">
                  {u.texto},{" "}
                  <Link href={u.href} className="inline-block min-h-6 font-medium text-primary-text underline underline-offset-4">{u.fornecedor}</Link>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
