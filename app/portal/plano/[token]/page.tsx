import type { Metadata } from "next";
import { CircleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { createAnonClient } from "@/lib/supabase/anon";
import { submitActionEvidence } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plano de ação", robots: { index: false, follow: false } };

type PortalAction = {
  id: string;
  title: string;
  due_date: string;
  status: "aberta" | "em_andamento" | "aguardando_validacao" | "concluida";
  evidence_note: string | null;
  return_note: string | null;
};
type Portal = { vendor: string; is_demo: boolean; actions: PortalAction[] };

const STATUS: Record<PortalAction["status"], string> = {
  aberta: "Aguardando sua resposta",
  em_andamento: "Aguardando sua resposta",
  aguardando_validacao: "Em validação pelo analista",
  concluida: "Validada",
};
const fmt = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("pt-BR");

export default async function PlanoPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const valid = /^[0-9a-f]{64}$/.test(token);
  const { data } = valid ? await createAnonClient().rpc("portal_actions_open", { p_token: token }) : { data: null };
  const p = data as Portal | null;
  const today = new Date().toISOString().slice(0, 10);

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
              Este link não existe, venceu ou foi substituído por um mais novo. Peça um novo link ao analista.
            </p>
          </Card>
        ) : (
          <>
            <div>
              <p className="text-sm text-muted-foreground">{p.vendor}</p>
              <h1 className="text-2xl font-semibold tracking-tight">Plano de ação</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Para cada ação, descreva a evidência da correção (nome do documento, print, relatório). O analista valida e pode
                devolver com uma observação. Não compartilhe este link.
              </p>
            </div>
            {sp.erro && (
              <Alert variant="destructive" role="alert">
                <CircleAlert aria-hidden="true" />
                <span>{sp.erro.slice(0, 300)}</span>
              </Alert>
            )}
            {sp.ok && (
              <Alert variant="info" role="status">
                <CircleCheck aria-hidden="true" />
                <span>Evidência enviada. Obrigado! O analista vai validar.</span>
              </Alert>
            )}
            {p.actions.map((a) => {
              const pending = a.status === "aberta" || a.status === "em_andamento";
              const late = pending && a.due_date < today;
              return (
                <Card key={a.id} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="font-medium">{a.title}</h2>
                    <Badge variant={a.status === "concluida" ? "success" : pending ? "warning" : "outline"}>{STATUS[a.status]}</Badge>
                  </div>
                  <p className={late ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"}>
                    Prazo: {fmt(a.due_date)}{late && " (vencido)"}
                  </p>
                  {a.return_note && (
                    <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-sm">Devolvida pelo analista: {a.return_note}</p>
                  )}
                  {!pending && a.evidence_note && <p className="text-sm text-muted-foreground">Sua evidência: {a.evidence_note}</p>}
                  {pending && (
                    <form action={submitActionEvidence.bind(null, token, a.id)} className="space-y-2">
                      <Label htmlFor={`ev-${a.id}`} className="text-xs">Evidência (mín. 10 caracteres)</Label>
                      <Textarea id={`ev-${a.id}`} name="evidence" required minLength={10} maxLength={2000} defaultValue={a.evidence_note ?? ""} />
                      <Button type="submit" size="sm">Enviar evidência</Button>
                    </form>
                  )}
                </Card>
              );
            })}
            {p.actions.length === 0 && <Card className="p-8 text-center text-sm text-muted-foreground">Nenhuma ação pendente.</Card>}
          </>
        )}
        <p className="text-center text-xs text-muted-foreground">Projeto de portfólio · dados sintéticos · não envie informação real</p>
      </main>
    </div>
  );
}
