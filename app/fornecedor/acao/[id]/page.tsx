import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck } from "lucide-react";
import { CabecalhoPortal } from "@/components/portal/cabecalho";
import { EvidenceForm } from "@/components/portal/evidence-form";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { FlashError } from "@/components/ui/flash-error";
import { dia, diaHora, hojeISO } from "@/lib/datas";
import { formatBytes, type EvidenceFile } from "@/lib/evidence/rules";
import { ETAPAS, etapa, linhaHistorico, porQue, separarEntregas, type AcaoAberta, type Entrega } from "@/lib/portal/acao";
import { quando } from "@/lib/portal/inicio";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plano de ação", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Uma correção do plano de ação (página 45 do desenho, UX-17i1): em que etapa está, por que foi pedida,
 * o envio da evidência e o histórico. O banco só abre correção do fornecedor de quem entrou (migração 095).
 */
export default async function VendorActionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/fornecedor/entrar");
  const { data } = await supabase.rpc("vendor_action_open", { p_action: id });
  const a = data as AcaoAberta | null;
  if (!a) notFound();

  const atual = etapa(a.status);
  const aberta = atual === 1;
  const { atual: ultima, anteriores, soltos } = separarEntregas(a);
  const hoje = hojeISO();
  const vencida = aberta && a.due_date < hoje;

  return (
    <div className="min-h-dvh bg-background">
      <CabecalhoPortal contato={a.contact} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <Link href="/fornecedor" className="inline-flex min-h-6 items-center gap-1 text-sm font-medium text-primary-text underline underline-offset-4">
          <ArrowLeft className="size-4" aria-hidden="true" /> Voltar ao início
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{a.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {a.vendor.replace(/\.$/, "")}. Plano de ação.{" "}
            {atual < 3 && (
              <span className={cn(vencida && "font-medium text-destructive")}>
                Prazo: {dia(a.due_date)}, {quando(a.due_date, hoje)}.
              </span>
            )}
            {atual === 2 && " Se o analista devolver, o prazo continua o mesmo."}
          </p>
        </div>

        <ol className="grid gap-2 sm:grid-cols-4" aria-label="Etapas da correção">
          {ETAPAS.map((e, i) => (
            <li key={e} aria-current={i === atual ? "step" : undefined}
              className={cn("border-t-4 pt-2 text-sm", i <= atual ? "border-primary" : "border-muted-foreground/30 text-muted-foreground", i === atual && "font-semibold")}>
              {i + 1}. {e}
              {i < atual && <span className="sr-only"> (feita)</span>}
            </li>
          ))}
        </ol>

        <FlashError key={crypto.randomUUID()} />
        {sp.ok === "evidencia" && a.status === "aguardando_validacao" && (
          <Alert variant="success" role="status"><CircleCheck aria-hidden="true" /><span>Evidência enviada. O analista vai conferir, e você recebe um aviso com o resultado.</span></Alert>
        )}
        {a.return_note && (
          <Alert variant="warning" role="status">
            <CircleAlert aria-hidden="true" />
            <span><strong>O analista devolveu a evidência.</strong> Motivo: {a.return_note}</span>
          </Alert>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] [&>*]:min-w-0">
          <Card className="space-y-4 p-5">
            <h2 className="text-lg font-semibold">{aberta ? "Enviar a evidência" : "O que você enviou"}</h2>
            {aberta && a.origin?.evidence_hint && (
              <p className="text-sm text-muted-foreground">O que costuma comprovar: {a.origin.evidence_hint}.</p>
            )}
            {aberta ? (
              <>
                {soltos.length > 0 && (
                  <div>
                    <p className="text-sm font-medium">Já anexado, ainda não enviado</p>
                    <Arquivos files={soltos} />
                  </div>
                )}
                <EvidenceForm actionId={a.id} alreadySent={a.files.length} />
              </>
            ) : ultima ? (
              <EntregaCorpo e={ultima} files={a.files} />
            ) : (
              <p className="text-sm">{a.evidence_note ?? "Sem descrição."}</p>
            )}
            {!aberta && a.remaining_note && a.status === "concluida" && (
              <p className="text-sm text-muted-foreground">A parte entregue foi aceita. O resto está em outra correção do plano.</p>
            )}
            {anteriores.length > 0 && (
              <div className="space-y-3 border-t pt-4">
                <h3 className="font-semibold">{aberta ? "O que você já enviou" : "Envios anteriores"}</h3>
                {anteriores.map((e) => (
                  <div key={e.n} className="space-y-2 rounded-md border p-3">
                    <p className="text-xs text-muted-foreground">
                      Envio {e.n}, {diaHora(e.submitted_at)}
                      {e.outcome === "devolvida" && e.decided_at ? `, devolvido em ${dia(e.decided_at)}` : ""}
                    </p>
                    <EntregaCorpo e={e} files={a.files} />
                    {e.return_note && <p className="break-words text-sm"><span className="font-medium">Motivo da devolução:</span> {e.return_note}</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="space-y-4 p-5">
            <div>
              <h2 className="text-lg font-semibold">Por que pedimos isso</h2>
              <p className="mt-2 text-sm">{porQue(a.origin)}</p>
              {a.origin && <p className="mt-2 border-l-2 pl-3 text-sm font-medium">{a.origin.question}</p>}
            </div>
            <div className="border-t pt-4">
              <h2 className="text-lg font-semibold">Histórico</h2>
              <ol className="mt-2 space-y-3 text-sm">
                {a.history.map((h) => {
                  const l = linhaHistorico(h);
                  return (
                    <li key={`${h.kind}-${h.at}`}>
                      <p className="font-medium">{l.titulo}</p>
                      <p className="text-xs text-muted-foreground">{diaHora(h.at)}, {l.quem}</p>
                    </li>
                  );
                })}
              </ol>
            </div>
            {aberta && (
              <p className="border-t pt-4 text-sm text-muted-foreground">Precisa de mais prazo? Fale com o analista de risco pelo e-mail do convite.</p>
            )}
          </Card>
        </div>
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}

function Arquivos({ files }: { files: EvidenceFile[] }) {
  return (
    <ul className="mt-2 space-y-2">
      {files.map((f) => (
        <li key={f.id} className="rounded-md border bg-muted/40 p-3 text-sm">
          <a href={`/evidencia/${f.id}`} className="break-all font-medium text-primary-text underline underline-offset-4">{f.file_name}</a>
          <span className="block text-xs text-muted-foreground">{formatBytes(f.size_bytes)}, {diaHora(f.created_at)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Texto, o que faltava e os arquivos de uma entrega. */
function EntregaCorpo({ e, files }: { e: Entrega; files: EvidenceFile[] }) {
  const dela = files.filter((f) => e.file_ids.includes(f.id));
  return (
    <div className="space-y-2 text-sm">
      <p className="whitespace-pre-wrap break-words">{e.evidence_note || "Sem descrição."}</p>
      {e.remaining_note && <p className="break-words"><span className="font-medium">O que falta:</span> {e.remaining_note}</p>}
      {dela.length > 0 ? <Arquivos files={dela} /> : <p className="text-muted-foreground">Sem arquivo neste envio.</p>}
    </div>
  );
}
