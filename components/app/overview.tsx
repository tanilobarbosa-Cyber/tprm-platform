import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Fingerprint, ScrollText, ShieldAlert, ShieldCheck, UserCog } from "lucide-react";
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

type Item = { text: string; href?: string };
type Module = { title: string; status: StageStatus; role: string; href: string };

/**
 * Platform architecture (ROADMAP "Direção do produto" item 7, SPEC 5.1c): the risk register is the
 * core and each module is a source that feeds it. TPRM feeds it today; Privacy is partial (privacy
 * enters through TPRM) and becomes its own source with the I2b module. Never list here what does not
 * exist in the app yet. Keep in sync with ROADMAP.md.
 */
const modules: Module[] = [
  { title: "Fornecedores (TPRM)", status: "disponivel", role: "Primeira origem: alimenta o registro hoje.", href: "/painel/fornecedores" },
  { title: "Riscos", status: "disponivel", role: "Núcleo: um registro, uma alçada, um apetite.", href: "/painel/riscos" },
  {
    title: "Privacidade (LGPD)",
    status: "parcial",
    role: "Hoje entra pelo TPRM; vira origem própria com o módulo.",
    href: "/painel/biblioteca",
  },
];

const riskNow: Item[] = [
  { text: "Registro único, com origem por módulo; risco não é apagado e não some com o fornecedor", href: "/painel/riscos" },
  { text: "Aceite formal pela alçada, com segregação de funções e validade", href: "/painel/riscos/aceites" },
  { text: "Apetite por categoria, proposto pelo CISO e aprovado pelo comitê", href: "/painel/riscos/apetite" },
  { text: "Carta de aceite congelada com hash SHA-256", href: "/painel/riscos/aceites" },
  { text: "20 indicadores de TPRM e do núcleo de riscos, com sentinelas de desvio", href: "/painel/indicadores#grupo-tprm" },
];
const riskNext = ["Fila de candidatos a risco (aceitar, fundir ou descartar)", "Risco sem fornecedor, com dono", "Controles críticos testados (RISK-07) e faixa por idade nos indicadores"];

const privacyNow: Item[] = [
  { text: "Tiering pelo tipo de dado: nenhum, pessoal comum ou sensível e de crianças", href: "/painel/fornecedores" },
  { text: "Nota de privacidade separada da nota de segurança no perfil de risco", href: "/painel/fornecedores" },
  { text: "Bloqueios na decisão: transferência internacional sem mecanismo do art. 33 e dado sensível sem criptografia" },
  { text: "Controles da LGPD e da ANPD na biblioteca; obrigatórios que valem só para quem trata dado pessoal", href: "/painel/biblioteca" },
  { text: "Riscos da categoria privacidade, vindos do TPRM, no mesmo registro", href: "/painel/riscos" },
  { text: "Papel do fornecedor no tratamento: operador, suboperador, controlador", href: "/painel/fornecedores" },
  { text: "Inventário de tratamento (ROPA), fechado por padrão, com fornecedores ligados", href: "/painel/privacidade/ropa" },
  { text: "Triagem de RIPD com parecer do Encarregado; alto risco vira risco no registro", href: "/painel/privacidade/ripd" },  { text: "10 indicadores de Privacidade com meta, faixa e CSV dos números", href: "/painel/indicadores" },
];
const privacyNext = [
  "RIPD completo (medidas, plano e revisão)",
  "Incidente no fornecedor com régua de comunicação à ANPD",
  "Privacidade como origem própria no registro de riscos",
];

function ItemList({ now, next }: { now: Item[]; next: string[] }) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 text-sm font-medium">Já funciona</h3>
        <ul className="space-y-2">
          {now.map((p) => {
            const content = (
              <>
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                {p.text}
              </>
            );
            return (
              <li key={p.text}>
                {p.href ? (
                  <Link href={p.href} className="flex items-start gap-2 text-sm hover:text-primary hover:underline">
                    {content}
                  </Link>
                ) : (
                  <span className="flex items-start gap-2 text-sm">{content}</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-medium">Em breve</h3>
        <ul className="space-y-2">
          {next.map((t) => (
            <li key={t} className="flex items-start gap-2 text-sm text-muted-foreground">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {t}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ModuleBox({ m, core }: { m: Module; core?: boolean }) {
  const badge = STATUS_BADGE[m.status];
  return (
    <Link
      href={m.href}
      className={`flex h-full flex-col gap-1 rounded-lg border p-4 hover:bg-accent ${core ? "border-primary bg-primary/10" : "border-primary/40 bg-accent/40"}`}
    >
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{m.title}</span>
        {core && <Badge className="text-[10px]">núcleo</Badge>}
        <Badge variant={badge.variant} className="text-[10px]">{badge.label}</Badge>
      </span>
      <span className="text-xs text-muted-foreground">{m.role}</span>
    </Link>
  );
}

export function Overview({ name, role }: { name: string; role: string | null }) {
  const status = [
    { icon: Fingerprint, title: "MFA", value: "Ativo nesta sessão", ok: true },
    { icon: UserCog, title: "Papel", value: role ?? "Sem papel atribuído", ok: Boolean(role) },
    { icon: ScrollText, title: "Trilha de auditoria", value: "Não se altera nem se apaga", ok: true },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Olá, {name}</h1>
        <p className="mt-1 text-muted-foreground">
          Login com MFA confirmado. O registro de riscos é o núcleo e o TPRM já o alimenta, do inventário à decisão, com achados e aceites de risco. A privacidade (LGPD) já pesa no tiering e na decisão; o módulo próprio, contratação, onboarding e offboarding chegam nos próximos incrementos.
        </p>
      </div>

      <section aria-labelledby="status-title">
        <h2 id="status-title" className="sr-only">Status de segurança</h2>
        <div className="grid gap-4 sm:grid-cols-3 [&>*]:min-w-0">
          {status.map(({ icon: Icon, title, value, ok }) => (
            <Card key={title}>
              <CardContent className="flex items-start gap-3 p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm text-muted-foreground">{title}</p>
                  <p className="font-medium">{value}</p>
                </div>
                {ok && <CheckCircle2 className="ml-auto size-5 shrink-0 text-success" aria-label="OK" />}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <Card data-tour="modulos">
        <CardHeader>
          <CardTitle>Plataforma de riscos em módulos</CardTitle>
          <CardDescription>O registro de riscos é o núcleo. Fornecedores e Privacidade são origens que o alimentam.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
            <ModuleBox m={modules[0]} />
            <span className="flex items-center justify-center text-muted-foreground" aria-hidden="true">
              <ArrowRight className="size-5 rotate-90 md:rotate-0" />
            </span>
            <ModuleBox m={modules[1]} core />
            <span className="flex items-center justify-center text-muted-foreground" aria-hidden="true">
              <ArrowLeft className="size-5 rotate-90 md:rotate-0" />
            </span>
            <ModuleBox m={modules[2]} />
          </div>
        </CardContent>
      </Card>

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

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Riscos · núcleo</CardTitle>
              <Badge variant="success" className="text-[10px]">Disponível</Badge>
            </div>
            <CardDescription>Todo risco segue o mesmo método, a mesma alçada e a mesma trilha, venha de onde vier.</CardDescription>
          </CardHeader>
          <CardContent>
            <ItemList now={riskNow} next={riskNext} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
              <CardTitle>Privacidade (LGPD)</CardTitle>
              <Badge variant="warning" className="text-[10px]">Parcial</Badge>
            </div>
            <CardDescription>Já pesa no tiering, no perfil de risco e na decisão do TPRM. O módulo próprio vem em seguida.</CardDescription>
          </CardHeader>
          <CardContent>
            <ItemList now={privacyNow} next={privacyNext} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
