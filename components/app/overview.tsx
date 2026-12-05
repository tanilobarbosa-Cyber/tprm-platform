import Link from "next/link";
import { ArrowRight, CheckCircle2, Fingerprint, ScrollText, UserCog } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const stages: { title: string; href?: string }[] = [
  { title: "Inventário, tiering e riscos", href: "/painel/fornecedores" },
  { title: "Due diligence" },
  { title: "Perfil de risco e decisão" },
  { title: "Contratação" },
  { title: "Onboarding" },
  { title: "Monitoramento" },
  { title: "Achados" },
  { title: "Offboarding" },
];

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
          Login com MFA confirmado. O inventário de fornecedores, com tiering, críticos e registro de riscos, já está disponível; as demais etapas chegam nos próximos incrementos.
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
          <CardDescription>Etapas que a plataforma vai cobrir, conforme o roadmap.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stages.map((s, i) => {
              const inner = (
                <>
                  <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${s.href ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm font-medium">{s.title}</span>
                    {s.href ? (
                      <Badge variant="success" className="text-[10px]">Disponível</Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px]">em breve</Badge>
                    )}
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
          <Link href="/painel/fornecedores" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            Abrir fornecedores <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
