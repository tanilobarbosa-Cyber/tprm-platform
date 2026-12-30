import Link from "next/link";
import { TourPalpite } from "@/components/app/tour-palpite";
import { Card } from "@/components/ui/card";
import type { CasoInicio, NumerosVisitante } from "@/lib/inicio/visitante";
import { plural } from "@/lib/plural";

const BORDA = { vendors: "border-t-module-vendors", privacy: "border-t-module-privacy", risk: "border-t-module-risk" } as const;

/**
 * Início do visitante da demo (desenho aprovado em 24/12/2026): um caso para decidir e a situação dos
 * três módulos. O palpite só começa o tour neste navegador; nada vai para o banco.
 */
export function InicioVisitante({ name, n, caso }: { name: string; n: NumerosVisitante; caso: CasoInicio | null }) {
  const modulos: { id: keyof typeof BORDA; titulo: string; valor: number; texto: string; href: string }[] = [
    { id: "vendors", titulo: "Terceiros", valor: n.fornecedores, texto: `${n.fornecedores === 1 ? "fornecedor" : "fornecedores"}, ${plural(n.criticos, "crítico", "críticos")}`, href: "/painel/fornecedores" },
    { id: "privacy", titulo: "Privacidade", valor: n.operacoes, texto: `${n.operacoes === 1 ? "operação" : "operações"} com dados pessoais`, href: "/painel/privacidade/ropa" },
    { id: "risk", titulo: "Riscos", valor: n.acima, texto: `acima do limite, de ${plural(n.riscos, "aberto", "abertos")} sem aceite`, href: "/painel/riscos?aba=acima" },
  ];
  const fatos: [string, string][] = caso
    ? [
        ["Importância", caso.critico ? "Crítico" : "Não crítico"],
        ["Perguntas respondidas", `${caso.respondidas} de ${caso.perguntas}`],
        ["Provas enviadas", plural(caso.provas, "arquivo", "arquivos")],
        ...(caso.mfaComprovado ? ([["Acesso com dois fatores", "Sim, comprovado"]] as [string, string][]) : []),
        ["Resultado", "Você descobre no caminho"],
      ]
    : [];
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Olá, {name}</h1>
        <p className="mt-1">Para equipes de segurança, privacidade e riscos: avaliar fornecedores e acompanhar riscos e dados pessoais num lugar só.</p>
      </div>

      {caso && (
        <section aria-labelledby="caso-titulo" className="grid items-center gap-8 rounded-xl border bg-brand-panel p-6 text-brand-panel-foreground sm:p-8 xl:grid-cols-[minmax(0,1fr)_21rem]">
          <div>
            <p className="text-sm font-semibold text-brand-accent">Um caso para você decidir</p>
            <h2 id="caso-titulo" className="mt-2 text-balance text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">
              Este fornecedor recebe dados dos seus clientes. Você aprovaria?
            </h2>
            <p className="mt-3 text-brand-panel-foreground/80">Dê seu palpite e veja, em 2 minutos, o que a avaliação encontrou.</p>
            <TourPalpite />
          </div>
          <div className="rounded-lg border border-brand-panel-foreground/20 bg-brand-panel-foreground/5 p-5">
            <p className="text-lg font-semibold">{caso.nome}</p>
            <p className="mt-0.5 text-sm text-brand-panel-foreground/80">Análise de dados de clientes</p>
            <dl className="mt-3 text-sm">
              {fatos.map(([rotulo, valor]) => (
                <div key={rotulo} className="flex justify-between gap-4 border-t border-brand-panel-foreground/20 py-2.5">
                  <dt className="text-brand-panel-foreground/80">{rotulo}</dt>
                  <dd className="text-right font-semibold">{valor}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      <ul className="grid gap-4 sm:grid-cols-3 sm:gap-6">
        {modulos.map((m) => (
          <li key={m.id}>
            <Card className={`h-full border-t-4 p-5 ${BORDA[m.id]}`}>
              <h2 className="text-sm font-semibold">
                <Link href={m.href} className="inline-block min-h-6 underline underline-offset-4">{m.titulo}</Link>
              </h2>
              <p className="mt-1 text-3xl font-semibold tabular-nums">{m.valor.toLocaleString("pt-BR")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{m.texto}</p>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
