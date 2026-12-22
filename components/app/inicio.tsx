import Link from "next/link";
import { CheckCircle2, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MODULO_LABEL, ordenar, prazoTexto, resumo, vencida, type Modulo } from "@/lib/inicio/tarefas";
import type { Inicio as Dados } from "@/lib/inicio/carregar";

/**
 * Início por papel (UX-6, item 17; página 3 do desenho): tarefas em ordem de prazo com o botão da
 * ação, a situação dos três módulos ao lado e o que espera outra pessoa. A tela só lê: cada botão
 * leva à página onde a ação já existe, e lá o banco confere papel e segregação de funções.
 */

const SELO: Record<Modulo, string> = {
  vendors: "bg-module-vendors/10 text-module-vendors",
  privacy: "bg-module-privacy/10 text-module-privacy",
  risk: "bg-module-risk/10 text-module-risk",
};
const PONTO: Record<Modulo, string> = {
  vendors: "bg-module-vendors",
  privacy: "bg-module-privacy",
  risk: "bg-module-risk",
};

export function Inicio({
  name,
  dados,
  hoje,
  podeCadastrar,
  soLeitura,
}: {
  name: string;
  dados: Dados;
  hoje: string;
  podeCadastrar: boolean;
  soLeitura: boolean;
}) {
  const tarefas = ordenar(dados.tarefas);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Olá, {name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {soLeitura ? "Seu acesso é só de leitura. Abaixo, a situação de cada módulo." : resumo(tarefas, hoje)}
          </p>
        </div>
        {podeCadastrar && (
          <Link href="/painel/fornecedores/novo" className={buttonVariants()}>
            <Plus aria-hidden="true" /> Novo fornecedor
          </Link>
        )}
      </div>

      <div className="grid gap-6 items-start lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
        <Card className="p-5">
          <h2 id="tarefas-title" className="mb-3 text-lg font-semibold">Suas tarefas</h2>
          {tarefas.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title={soLeitura ? "Nenhuma tarefa no acesso de leitura" : "Nada com você agora"}
              description={
                soLeitura
                  ? "Você pode abrir qualquer tela do menu para ler. Ações ficam com a equipe."
                  : "Quando algo precisar de você, como validar uma correção ou assinar um aceite, aparece aqui com o prazo."
              }
            />
          ) : (
            <div className="rola-x relative overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <caption className="sr-only">Suas tarefas, em ordem de prazo</caption>
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="px-3 py-2 font-medium">Tarefa</th>
                    <th scope="col" className="px-3 py-2 font-medium">Módulo</th>
                    <th scope="col" className="px-3 py-2 font-medium">Prazo</th>
                    <th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Ação</span></th>
                  </tr>
                </thead>
                <tbody>
                  {tarefas.map((t) => (
                    <tr key={t.key} className="border-b last:border-0">
                      <td className="px-3 py-3">
                        <p className="font-medium">{t.titulo}</p>
                        <p className="text-xs text-muted-foreground">{t.detalhe}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${SELO[t.modulo]}`}>{MODULO_LABEL[t.modulo]}</span>
                      </td>
                      <td className={`whitespace-nowrap px-3 py-3 ${vencida(t, hoje) ? "font-semibold" : t.prazo ? "" : "text-muted-foreground"}`}>
                        {prazoTexto(t.prazo, hoje)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Link href={t.href} className={buttonVariants({ variant: "outline" })}>
                          {t.acao}
                          <span className="sr-only">: {t.titulo}, {t.detalhe}</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card data-tour="modulos" className="p-5">
            <h2 className="mb-3 text-lg font-semibold">Situação por módulo</h2>
            <ul className="divide-y">
              {dados.situacao.map((m) => (
                <li key={m.modulo} className="py-3 first:pt-0">
                  <Link href={m.href} className="group flex items-start gap-3">
                    <span aria-hidden="true" className={`mt-1.5 size-2.5 shrink-0 rounded-full ${PONTO[m.modulo]}`} />
                    <span>
                      <span className="block font-semibold group-hover:underline">{m.titulo}</span>
                      <span className="block text-xs text-muted-foreground">{m.texto}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/painel/indicadores" className="mt-3 inline-block text-sm font-medium text-primary underline underline-offset-4">
              Ver indicadores
            </Link>
          </Card>

          {!soLeitura && (
            <Card className="p-5">
              <h2 className="mb-3 text-lg font-semibold">Aguardando outra pessoa</h2>
              {dados.aguardando.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nada que você pediu está parado com outra pessoa.</p>
              ) : (
                <ul className="space-y-3">
                  {dados.aguardando.map((w) => (
                    <li key={w.key}>
                      <Link href={w.href} className="group block">
                        <span className="block text-sm font-semibold group-hover:underline">{w.titulo}</span>
                        <span className="block text-xs text-muted-foreground">{w.situacao}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
