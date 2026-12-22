import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bot,
  ClipboardCheck,
  FileSignature,
  Gauge,
  Radar,
  ScrollText,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const features: { icon: typeof Radar; ready: boolean | "parcial"; title: string; text: string }[] = [
  { icon: Radar, ready: true, title: "Inventário e tiering", text: "Tier de risco, marca de fornecedor crítico e registro de riscos com aceite formal." },
  { icon: ClipboardCheck, ready: true, title: "Due diligence", text: "Questionário por tier, portal do fornecedor, evidências e controles obrigatórios da empresa." },
  { icon: Bot, ready: false, title: "IA com revisão humana", text: "A IA diz se a evidência comprova ou só declara o controle. A pessoa decide." },
  { icon: Gauge, ready: true, title: "Perfil de risco do fornecedor", text: "Avaliação do questionário, qualidade da evidência e rating externo passivo, lado a lado, com decisão auditada." },
  { icon: ShieldCheck, ready: "parcial", title: "Privacidade (LGPD)", text: "Já no tiering, na nota de privacidade, nos bloqueios da decisão (ex.: art. 33), no papel do fornecedor no tratamento, no inventário (ROPA) e na triagem de RIPD. Em breve: RIPD completo e incidentes com a ANPD." },
  { icon: FileSignature, ready: false, title: "Contratação e offboarding", text: "Cláusulas mínimas, plano de saída e eliminação de dados com evidência." },
  { icon: BarChart3, ready: false, title: "KPIs e KRIs", text: "Cobertura, reavaliações em dia, achados vencidos, críticos sem plano." },
  { icon: ScrollText, ready: true, title: "Trilha de auditoria", text: "Cada decisão gravada com antes e depois, sem edição nem exclusão." },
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
            Plataforma de TPRM em construção, com tiering, perfil de risco de fornecedores, análise de evidências por IA com revisão
            humana e indicadores de risco, sobre uma biblioteca de controles multi-framework (ISO 27001, NIST CSF, CIS,
            LGPD e outros). Hoje já funcionam o inventário com tiering, a due diligence com portal do fornecedor, o perfil
            de risco com decisão auditada, achados e aceites de risco, além de MFA obrigatório, controle de acesso no banco e
            trilha de auditoria.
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
              O que a plataforma vai cobrir
            </h2>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Cada etapa com dono, evidência e registro de auditoria. Entregas em incrementos, com o roadmap público no repositório.
            </p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {features.map(({ icon: Icon, ready, title, text }) => (
                <li key={title}>
                  <Card className="h-full">
                    <CardContent className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="size-5" aria-hidden="true" />
                        </span>
                        <Badge variant={ready === "parcial" ? "warning" : ready ? "success" : "outline"}>
                          {ready === "parcial" ? "Parcial" : ready ? "Disponível" : "Em construção"}
                        </Badge>
                      </div>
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
        <span>Centerline · GRC · Tanilo Barbosa</span>
        <span className={cn("inline-flex items-center gap-1.5")}>
          <ShieldCheck className="size-4" aria-hidden="true" /> MFA, acesso por papel e trilha que não se apaga
        </span>
      </footer>
    </div>
  );
}
