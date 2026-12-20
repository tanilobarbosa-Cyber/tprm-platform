import type { Metadata } from "next";
import { CircleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/field";
import { createAnonClient } from "@/lib/supabase/anon";
import { ANSWER_LABEL, DOMAIN } from "@/lib/vendors/labels";
import { savePortal } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questionário de segurança", robots: { index: false, follow: false } };

type Portal = {
  vendor: string;
  questionnaire: string;
  contact_name: string;
  due_date: string;
  status: string;
  is_demo: boolean;
  items: { position: number; domain: string; question: string; evidence_hint: string | null; na_allowed?: boolean }[];
  answers: { position: number; answer: string; comment: string | null; evidence_note: string | null; na_justification: string | null }[];
};

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const valid = /^[0-9a-f]{64}$/.test(token);
  const { data } = valid ? await createAnonClient().rpc("portal_open", { p_token: token }) : { data: null };
  const p = data as Portal | null;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <Brand className="text-sm" />
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-4" aria-hidden="true" /> Portal do fornecedor
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        {!p ? (
          <Card className="p-8 text-center">
            <h1 className="text-xl font-semibold">Link inválido ou expirado</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Este link não existe, venceu ou foi substituído por um mais novo. Peça um novo link ao analista que enviou o
              questionário.
            </p>
          </Card>
        ) : (
          <Questionnaire token={token} p={p} erro={sp.erro} ok={sp.ok} />
        )}
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}

function Questionnaire({ token, p, erro, ok }: { token: string; p: Portal; erro?: string; ok?: string }) {
  const readOnly = p.status === "respondido";
  const done = p.answers.length;
  const total = p.items.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const due = new Date(p.due_date + "T00:00:00").toLocaleDateString("pt-BR");
  const domains = Object.keys(DOMAIN).filter((d) => p.items.some((i) => i.domain === d));

  return (
    <>
      <div>
        <p className="text-sm text-muted-foreground">{p.vendor}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{p.questionnaire}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Olá, {p.contact_name}. Prazo: <strong className="text-foreground">{due}</strong>. Você pode salvar e voltar depois pelo
          mesmo link. Não compartilhe este link.
        </p>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso">
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <span className="text-sm tabular-nums">{done}/{total}</span>
        </div>
      </div>

      {erro && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <span>{erro.slice(0, 300)}</span>
        </Alert>
      )}
      {(ok || readOnly) && (
        <Alert variant="info" role="status">
          <CircleCheck aria-hidden="true" />
          <span>
            {readOnly
              ? "Questionário enviado. Obrigado! O analista vai revisar e pode pedir complementos. Abaixo, suas respostas (só leitura)."
              : "Respostas salvas."}
          </span>
        </Alert>
      )}

      <Card className="p-4 text-sm text-muted-foreground">
        Regras: <strong className="text-foreground">Sim</strong> ou <strong className="text-foreground">Parcial</strong> pedem um
        arquivo de evidência, que só pode ser anexado no{" "}
        <a href="/fornecedor/entrar" className="font-medium text-primary hover:underline">Portal do fornecedor (entrar com seu e-mail)</a>.
        Por este link você pode adiantar as respostas, mas o envio final com Sim/Parcial é feito lá. <strong className="text-foreground">N/A</strong> pede uma justificativa
        técnica. Só é possível enviar com todas as perguntas respondidas.
      </Card>

      <form action={savePortal.bind(null, token)} className="space-y-6">
        {domains.map((d) => (
          <section key={d} aria-labelledby={`d-${d}`} className="space-y-3">
            <h2 id={`d-${d}`} className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{DOMAIN[d]}</h2>
            {p.items
              .filter((i) => i.domain === d)
              .map((i) => {
                const a = p.answers.find((x) => x.position === i.position);
                return (
                  <Card key={i.position} className="space-y-3 p-4">
                    <input type="hidden" name="position" value={i.position} />
                    <fieldset disabled={readOnly} className="space-y-3">
                      <legend className="text-sm font-medium">
                        <span className="mr-1 tabular-nums text-muted-foreground">{i.position}.</span>
                        {i.question}
                      </legend>
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(ANSWER_LABEL).filter(([k]) => k !== "na" || i.na_allowed !== false).map(([k, l]) => (
                          <label key={k} className="flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                            <input type="radio" name={`a-${i.position}`} value={k} defaultChecked={a?.answer === k} className="size-4" />
                            {l}
                          </label>
                        ))}
                      </div>
                      {i.na_allowed === false && (
                        <p className="text-xs text-muted-foreground">Controle de bloqueio ou obrigatório: não aceita N/A.</p>
                      )}
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <label htmlFor={`e-${i.position}`} className="text-xs text-muted-foreground">
                            Evidência (Sim/Parcial){i.evidence_hint && `: ${i.evidence_hint}`}
                          </label>
                          <Input id={`e-${i.position}`} name={`e-${i.position}`} defaultValue={a?.evidence_note ?? ""} maxLength={500} />
                        </div>
                        <div>
                          <label htmlFor={`n-${i.position}`} className="text-xs text-muted-foreground">Justificativa técnica (N/A)</label>
                          <Input id={`n-${i.position}`} name={`n-${i.position}`} defaultValue={a?.na_justification ?? ""} maxLength={1000} />
                        </div>
                      </div>
                      <div>
                        <label htmlFor={`c-${i.position}`} className="text-xs text-muted-foreground">Comentário (opcional)</label>
                        <Textarea id={`c-${i.position}`} name={`c-${i.position}`} defaultValue={a?.comment ?? ""} maxLength={2000} rows={2} />
                      </div>
                    </fieldset>
                  </Card>
                );
              })}
          </section>
        ))}
        {!readOnly && (
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-3 border-t bg-background/95 py-4 backdrop-blur">
            <Button type="submit" name="intent" value="salvar" variant="outline">Salvar e continuar depois</Button>
            <Button type="submit" name="intent" value="enviar">Enviar respostas</Button>
          </div>
        )}
      </form>
    </>
  );
}
