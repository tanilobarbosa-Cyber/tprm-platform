import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { CabecalhoPortal } from "@/components/portal/cabecalho";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashError } from "@/components/ui/flash-error";
import { dia, hojeISO } from "@/lib/datas";
import { entregues, pedidos, proximo, quando, type Painel } from "@/lib/portal/inicio";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Portal do fornecedor", robots: { index: false, follow: false } };

/**
 * Início do fornecedor (página 40 do desenho, UX-17i1): o próximo passo no topo, com prazo, e questionário e
 * plano de ação na mesma lista. As âncoras #questionarios e #acoes seguem valendo (e-mails e convites já enviados).
 */
export default async function VendorPortalPage() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/fornecedor/entrar");

  const { data: session } = await supabase.rpc("vendor_session");
  const { data } = session ? await supabase.rpc("vendor_dashboard") : { data: null };
  const d = data as Painel | null;
  const hoje = hojeISO();
  const lista = d ? pedidos(d, hoje) : [];
  const passo = proximo(lista);
  const prontos = d ? entregues(d, dia) : [];

  return (
    <div className="min-h-dvh bg-background">
      <CabecalhoPortal contato={d?.contact} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        {!d ? (
          <Card className="p-8 text-center">
            <h1 className="text-xl font-semibold">Sem acesso ao portal</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Este e-mail não está cadastrado como contato ativo de um fornecedor. Fale com o analista da empresa contratante.
            </p>
          </Card>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Olá, {d.contact}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{d.vendor}</p>
            </div>

            <FlashError key={crypto.randomUUID()} />

            <section aria-labelledby="proximo-passo" className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-foreground p-5 text-background dark:border dark:border-primary dark:bg-card dark:text-foreground">
              <div className="min-w-0">
                <p className="text-xs font-medium opacity-80">Próximo passo</p>
                <h2 id="proximo-passo" className="mt-1 text-lg font-semibold">{passo ? passo.passo.titulo : "Nada com você agora"}</h2>
                <p className="mt-1 text-sm opacity-90">
                  {passo ? passo.passo.texto : prontos.length > 0 ? "Você já entregou tudo o que pedimos. Se o analista precisar de algo, você recebe um aviso por e-mail." : "Quando houver um pedido, ele aparece aqui e você recebe um aviso por e-mail."}
                </p>
              </div>
              {passo && <Link href={passo.href} className={buttonVariants()}>{passo.acao}</Link>}
            </section>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
              <div className="space-y-6">
                <Card id="questionarios" className="scroll-mt-6 p-5">
                  <h2 id="acoes" className="scroll-mt-6 text-lg font-semibold">O que pedimos a você</h2>
                  {lista.length === 0 ? (
                    <EmptyState icon={CheckCircle2} title="Nenhum pedido aberto" />
                  ) : (
                    <ul className="mt-3 divide-y border-t">
                      {lista.map((p) => (
                        <li key={p.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                          <div className="min-w-0 flex-1 basis-64">
                            <p className="font-medium">
                              {p.titulo}
                              {p.voltou && <Badge variant="warning" className="ml-2">voltou para você</Badge>}
                            </p>
                            <p className="text-sm text-muted-foreground">{p.detalhe}</p>
                          </div>
                          <p className={cn("whitespace-nowrap text-sm", p.vencido && "font-medium text-destructive")}>
                            {p.vencido ? `${dia(p.prazo)}, ${quando(p.prazo, hoje)}` : `Até ${dia(p.prazo)}`}
                          </p>
                          <Link href={p.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
                            {p.acao}<span className="sr-only">: {p.titulo}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                {prontos.length > 0 && (
                  <Card className="p-5">
                    <h2 className="text-lg font-semibold">Já enviado</h2>
                    <ul className="mt-3 divide-y border-t">
                      {prontos.map((p) => (
                        <li key={p.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                          <div className="min-w-0 flex-1 basis-64">
                            <p className="font-medium">{p.titulo}</p>
                            <p className="text-sm text-muted-foreground">{p.detalhe}</p>
                          </div>
                          <Link href={p.href} className="inline-flex min-h-6 items-center text-sm font-medium text-primary-text underline underline-offset-4">
                            {p.acao}<span className="sr-only">: {p.titulo}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
              </div>

              <Card className="p-5">
                <h2 className="text-lg font-semibold">Como funciona</h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
                  <li>Você responde e anexa os arquivos.</li>
                  <li>O analista revisa e pode pedir complemento.</li>
                  <li>Você recebe um aviso a cada mudança.</li>
                </ol>
                <h3 className="mt-4 border-t pt-4 text-sm font-semibold">Precisa de ajuda ou de mais prazo?</h3>
                <p className="mt-1 text-sm">Fale com o analista de risco pelo e-mail do convite.</p>
              </Card>
            </div>
          </>
        )}
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}
