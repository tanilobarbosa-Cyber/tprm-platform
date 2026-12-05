import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  ClipboardCheck,
  FileSignature,
  Gauge,
  LogOut,
  Radar,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const features = [
  { icon: Radar, title: "Inventário e tiering", text: "Risco inerente por tipo de dado, acesso, criticidade e volume." },
  { icon: ClipboardCheck, title: "Due diligence", text: "Questionário por tier com controles da ISO 27001 Anexo A e LGPD." },
  { icon: Bot, title: "IA com revisão humana", text: "A IA diz se a evidência comprova ou só declara o controle. A pessoa decide." },
  { icon: Gauge, title: "Scorecard do fornecedor", text: "Domínios ponderados, conceito de A a E e tendência entre ciclos." },
  { icon: FileSignature, title: "Contratação", text: "Checklist de cláusulas: DPA, auditoria, incidentes, suboperadores." },
  { icon: BarChart3, title: "KPIs e KRIs", text: "Cobertura, reavaliações em dia, achados vencidos, críticos sem plano." },
  { icon: ScrollText, title: "Trilha de auditoria", text: "Cada decisão gravada com antes e depois, sem edição nem exclusão." },
  { icon: LogOut, title: "Offboarding", text: "Revogação de acessos e evidência de eliminação de dados." },
];

export default function Home() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Brand />
        <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Entrar
        </Link>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-20">
          <Badge>
            <ShieldCheck aria-hidden="true" /> Projeto de portfólio · dados 100% sintéticos
          </Badge>
          <h1 className="mt-5 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Gestão de risco de terceiros, do cadastro ao offboarding.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Plataforma de TPRM com tiering, scorecard de fornecedores, análise de evidências por IA com revisão humana e
            indicadores de risco, alinhada à ISO/IEC 27001:2022 e à LGPD.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/login" className={buttonVariants({ size: "lg" })}>
              Acessar a plataforma <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section aria-labelledby="ciclo" className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 id="ciclo" className="text-2xl font-semibold tracking-tight">
              O ciclo de vida completo
            </h2>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Cada etapa com dono, evidência e registro de auditoria.
            </p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {features.map(({ icon: Icon, title, text }) => (
                <li key={title}>
                  <Card className="h-full">
                    <CardContent className="p-5">
                      <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-5" aria-hidden="true" />
                      </span>
                      <h3 className="mt-4 font-medium">{title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                    </CardContent>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <span>TPRM Platform · Tanilo Barbosa</span>
        <span className={cn("inline-flex items-center gap-1.5")}>
          <ShieldCheck className="size-4" aria-hidden="true" /> MFA, RLS e auditoria append-only
        </span>
      </footer>
    </div>
  );
}
