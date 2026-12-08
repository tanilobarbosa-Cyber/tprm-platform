import Link from "next/link";
import { ArrowRight, CheckCircle2, Fingerprint, ScrollText, UserCog } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type StageStatus = "disponivel" | "parcial" | "em_breve";

/**
 * Lifecycle stages shown on the overview. Keep in sync with the "Ciclo de vida de TPRM coberto"
 * table in ROADMAP.md: a stage is "disponivel" only when its main flow works end to end, and
 * "parcial" when part of it is delivered (the note says what is still missing).
 */
const stages: { title: string; status: StageStatus; note: string; href?: string }[] = [
  {
    title: "Inventário, tiering e riscos",
    status: "disponivel",
    note: "Cadastro, tiering, fornecedores críticos e registro de riscos.",
    href: "/painel/fornecedores",
  },
  {
    title: "Due diligence",
    status: "disponivel",
    note: "Questionários por tier, portal do fornecedor, evidências e controles obrigatórios.",
    href: "/painel/avaliacoes",
  },
  {
    title: "Perfil de risco e decisão",
    status: "disponivel",
    note: "Nota, conceito, rating externo e veredito na ficha de cada fornecedor.",
    href: "/painel/fornecedores",
  },
  { title: "Contratação", status: "em_breve", note: "Checklist de cláusulas de segurança e privacidade." },
  { title: "Onboarding", status: "em_breve", note: "Ativação só com perfil aprovado e cláusulas mínimas." },
  {
    title: "Monitoramento",
    status: "parcial",
    note: "Reavaliação por tier, rating externo e validade dos aceites; eventos e incidentes em breve.",
    href: "/painel/riscos",
  },
  {
    title: "Achados e aceites",
    status: "disponivel",
    note: "Achados com SLA e plano de ação na ficha do fornecedor; aceite formal pela alçada.",
    href: "/painel/riscos/aceites",
  },
  { title: "Offboarding", status: "em_breve", note: "Checklist de encerramento, acessos e dados." },
];

const STATUS_BADGE: Record<StageStatus, { label: string; variant: "success" | "warning" | "outline" }> = {
  disponivel: { label: "Disponível", variant: "success" },
  parcial: { label: "Parcial", variant: "warning" },
  em_breve: { label: "em breve", variant: "outline" },
};

export function Overview({ name, role }: { name: string; role: string | null }) {
  const status = [
    { icon: Fingerprint, title: "MFA", value: "Ativo nesta sessão", ok: true },
    { icon: UserCog, title: "Papel", value: role ?? "Sem papel atribuído", ok: Boolean(role) },
    { icon: ScrollText, title: "Trilha de auditoria", value: "Append-only no banco", ok: true },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Olá, {name}</h1>
        <p className="mt-1 text-muted-foreground">
          Login com MFA confirmado. O ciclo já funciona do inventário à decisão, com due diligence, achados e aceites de risco; o monitoramento está em parte, e contratação, onboarding e offboarding chegam nos próximos incrementos.
        </p>
      </div>

      <section aria-labelledby="status-title">
        <h2 id="status-title" className="sr-only">Status de segurança</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {status.map(({ icon: Icon, title, value, ok }) => (
            <Card key={title}>
              <CardContent className="flex items-start gap-3 p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">{title}</p>
                  <p className="truncate font-medium">{value}</p>
                </div>
                {ok && <CheckCircle2 className="ml-auto size-5 shrink-0 text-success" aria-label="OK" />}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Ciclo de vida de TPRM</CardTitle>
          <CardDescription>Clique numa etapa disponível para abrir a tela correspondente.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stages.map((s, i) => {
              const badge = STATUS_BADGE[s.status];
              const inner = (
                <>
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.href ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm font-medium">{s.title}</span>
                    <Badge variant={badge.variant} className="text-[10px]">{badge.label}</Badge>
                    <span className="block text-xs text-muted-foreground">{s.note}</span>
                  </span>
                </>
              );
              return (
                <li key={s.title}>
                  {s.href ? (
                    <Link href={s.href} className="flex h-full items-start gap-3 rounded-lg border border-primary/40 bg-accent/40 p-3 hover:bg-accent">
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex h-full items-start gap-3 rounded-lg border p-3 text-muted-foreground">{inner}</div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/painel/fornecedores" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Abrir fornecedores <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link href="/painel/avaliacoes" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Abrir avaliações <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
