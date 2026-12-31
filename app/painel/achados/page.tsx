import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Alert } from "@/components/ui/alert";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { LEVEL_CLASS, LEVEL_LABEL, ROLE_LABEL } from "@/lib/vendors/labels";
import { carregarAchados } from "@/lib/vendors/achados-carregar";
import { comQuemTexto, contar, ehEquipeTprm, ehFiltro, filtrar, FILTROS, PASSO_LABEL, prazoCurto, type Filtro } from "@/lib/vendors/achados";
import { dia, hojeISO } from "@/lib/datas";
import { isReadOnlyRole } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Achados e planos" };

/**
 * Achados e planos (UX-9, item 18; página 5 do desenho). Lista de leitura: os botões levam à
 * ficha do fornecedor, onde validar, devolver e cobrar já existem com as checagens do banco.
 */
export default async function AchadosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, userId, name, role } = await requireStaff();
  const hoje = hojeISO();
  const filtro: Filtro = ehFiltro(sp.f) ? sp.f : "todos";
  const { linhas, truncado, erro } = await carregarAchados(supabase, { userId, role, hoje });
  const n = contar(linhas);
  const lista = filtrar(linhas, filtro);
  const equipe = ehEquipeTprm(role);
  const legenda = FILTROS.find((f) => f.id === filtro)?.label ?? "Todos";

  return (
    <AppShell active="/painel/achados" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Achados e planos" }]} />
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Achados e planos</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Falhas encontradas nas avaliações, com dono, prazo e o próximo passo.
              {isReadOnlyRole(role) && " Você vê sem poder alterar."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="/painel/achados/csv" className={buttonVariants({ variant: "outline" })} download>
              Exportar CSV
            </a>
            {equipe && (
              <Link href="/painel/achados/novo" className={buttonVariants()}>
                Novo achado
              </Link>
            )}
          </div>
        </div>

        <FlashMessage ok={sp.ok} />
        {erro && <Alert variant="warning">Parte da lista não carregou. Recarregue a página; se continuar, avise a equipe de TPRM.</Alert>}
        {truncado && <Alert variant="warning">Mostrando os 1.000 achados com prazo mais próximo. Use o CSV ou a ficha de cada fornecedor para o resto.</Alert>}

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Abertos" value={n.abertos} />
          <Stat label="Vencidos" value={n.vencidos} />
          <Stat label="Para validar" value={n.paraValidar} />
          <Stat label="Com o fornecedor" value={n.comFornecedor} />
          <Stat label="Graves sem risco" value={n.semRisco} />
        </dl>

        <Card className="space-y-4 p-4">
          <nav aria-label="Filtrar achados" className="flex flex-wrap gap-2">
            {FILTROS.map((f) => (
              <Link
                key={f.id}
                href={f.id === "todos" ? "/painel/achados" : `/painel/achados?f=${f.id}`}
                aria-current={f.id === filtro ? "page" : undefined}
                className={cn(
                  "rounded-md border px-3 py-1.5 text-sm font-medium",
                  f.id === filtro ? "border-primary bg-primary/10 text-primary-text" : "hover:bg-muted",
                )}
              >
                {f.label}
              </Link>
            ))}
          </nav>

          {lista.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title={filtro === "todos" ? "Nenhum achado aberto" : `Nenhum achado em "${legenda}"`}
              description={
                filtro === "todos"
                  ? "Achados nascem das respostas do questionário que falham ou do registro manual da equipe de TPRM."
                  : undefined
              }
              action={
                filtro !== "todos" ? (
                  <Link href="/painel/achados" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Ver todos
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="rola-x relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Achados abertos: {legenda}. Vencidos primeiro, depois por severidade e prazo.</caption>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Achado</th>
                    <th scope="col" className="px-3 py-2 font-medium">Severidade</th>
                    <th scope="col" className="px-3 py-2 font-medium">Com quem</th>
                    <th scope="col" className="px-3 py-2 font-medium">Prazo</th>
                    <th scope="col" className="px-3 py-2 font-medium">Próximo passo</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((l) => {
                    const curto = prazoCurto(l.due_date, hoje);
                    return (
                      <tr key={l.id} className="border-b last:border-0">
                        <td className="px-3 py-3">
                          <span className="block font-medium">{l.title}</span>
                          <span className="block text-xs text-muted-foreground">{l.vendor_name}</span>
                        </td>
                        <td className="px-3 py-3">
                          <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", LEVEL_CLASS[l.severity])}>{LEVEL_LABEL[l.severity]}</span>
                          {l.sem_risco && <span className="mt-1 block text-xs text-muted-foreground">sem risco ligado</span>}
                        </td>
                        <td className="px-3 py-3">{comQuemTexto(l)}</td>
                        <td className={cn("whitespace-nowrap px-3 py-3 tabular-nums", l.vencido && "font-semibold")}>
                          {curto ?? dia(l.due_date)}
                          {curto && <span className="sr-only">, prazo {dia(l.due_date)}</span>}
                        </td>
                        <td className="px-3 py-3">
                          <Link
                            href={`/painel/fornecedores/${l.vendor_id}?aba=achados#${l.ancora}`}
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                            aria-label={`${PASSO_LABEL[l.passo]}: ${l.title}, ${l.vendor_name}`}
                          >
                            {PASSO_LABEL[l.passo]}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <p className="text-xs text-muted-foreground">
          As cores só indicam severidade. Validar, devolver e cobrar acontecem na ficha do fornecedor; quem enviou a evidência ou é dono da ação não valida.
        </p>
      </div>
    </AppShell>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString("pt-BR")}</dd>
    </Card>
  );
}
