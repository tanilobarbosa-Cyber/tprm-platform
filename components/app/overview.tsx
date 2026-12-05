import { CheckCircle2, Fingerprint, ScrollText, UserCog } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const stages = [
  "Inventário e tiering",
  "Due diligence",
  "Scorecard e decisão",
  "Contratação",
  "Onboarding",
  "Monitoramento",
  "Achados",
  "Offboarding",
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
          Login com MFA confirmado. Os módulos do ciclo de vida de TPRM chegam nos próximos incrementos.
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
          <CardDescription>Etapas que a plataforma vai cobrir, conforme o roadmap. Disponíveis nos próximos incrementos.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stages.map((s, i) => (
              <li key={s} className="flex items-center gap-3 rounded-lg border p-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                  {i + 1}
                </span>
                <span className="text-sm font-medium">{s}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
