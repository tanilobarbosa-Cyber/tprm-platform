import Link from "next/link";
import { Brand } from "@/components/brand";
import { LinhaCenterline } from "@/components/marca/linha";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

/**
 * Página inicial (página 49 do desenho, UX-15d). Diz para que serve antes de falar da tecnologia,
 * com o risco no centro: terceiros e privacidade alimentam o mesmo registro de riscos.
 * Diferenças do desenho (motivo na conferência da UX-15d): sem números no painel escuro (a página
 * é pública e não lê dados) e sem "Ver o tour em vídeo" enquanto o vídeo não existir.
 */
const REPO = "https://github.com/tanilobarbosa-Cyber/tprm-platform";

const modulos = [
  { titulo: "Terceiros", texto: "Do pedido à decisão, com portal do fornecedor e scorecard versionado." },
  { titulo: "Privacidade", texto: "Operações com dados pessoais (ROPA), bases legais e triagem de RIPD." },
  { titulo: "Riscos", texto: "Um registro só, com apetite, limite e aceite formal por alçada." },
  { titulo: "Indicadores", texto: "KPIs e KRIs com meta, faixa e tendência, para o comitê." },
];

const seguranca = [
  "Login em duas etapas (MFA) para toda a equipe.",
  "Regras de acesso no banco: cada papel vê e grava só o que é seu.",
  "Quem propõe não aprova, e a trilha de auditoria não se apaga.",
];

export default function Home() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Brand tagline />
        <nav aria-label="Página inicial" className="flex items-center gap-4 text-sm sm:gap-6">
          <a href="#modulos" className="hidden font-medium text-primary-text underline underline-offset-4 sm:inline">
            Módulos
          </a>
          <a href="#seguranca" className="hidden font-medium text-primary-text underline underline-offset-4 sm:inline">
            Segurança
          </a>
          <a href={REPO} className="hidden font-medium text-primary-text underline underline-offset-4 sm:inline">
            GitHub
          </a>
          <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Entrar
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 sm:pt-20 lg:grid-cols-[1.1fr_1fr] [&>*]:min-w-0">
          <div>
            <Badge>Projeto de portfólio, dados 100% sintéticos</Badge>
            <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              Terceiros, privacidade e riscos <span className="text-primary-text">na mesma linha.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted-foreground">
              Uma plataforma de GRC com o risco no centro. Terceiros e privacidade alimentam o mesmo registro de riscos,
              com a mesma régua, a mesma alçada e a mesma trilha. Saiba se pode contratar um fornecedor, quem aprovou e com
              que prova.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/visitante/entrar" className={buttonVariants({ size: "lg" })}>
                Entrar na demo
              </Link>
              <a href={REPO} className={buttonVariants({ variant: "outline", size: "lg" })}>
                Código no GitHub
              </a>
            </div>
            <p className="mt-3 text-sm text-muted-foreground">A demo é por convite pessoal.</p>
          </div>

          <div className="rounded-xl bg-brand-panel p-6 text-brand-panel-foreground sm:p-8">
            <p className="font-mono text-xs text-brand-panel-foreground/70">centerline / visão geral</p>
            <LinhaCenterline
              className="mt-8"
              rotulos={{
                ponta1: "Terceiros",
                centro: "Riscos e privacidade",
                ponta2: "Indicadores",
                detalhe: ["do pedido à decisão", "um registro, um apetite", "KPIs e KRIs"],
              }}
            />
          </div>
        </section>

        <section id="modulos" aria-labelledby="modulos-titulo" className="border-t bg-muted/40">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <h2 id="modulos-titulo" className="text-xl font-semibold tracking-tight">
              Módulos
            </h2>
            <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {modulos.map((m) => (
                <li key={m.titulo}>
                  <h3 className="font-medium">{m.titulo}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{m.texto}</p>
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-muted-foreground">
              Uma biblioteca de controles (ISO/IEC 27001, NIST CSF 2.0, CIS, LGPD e outros) liga os módulos. Os próximos
              passos estão no roadmap público do repositório.
            </p>
          </div>
        </section>

        <section id="seguranca" aria-labelledby="seguranca-titulo" className="border-t">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <h2 id="seguranca-titulo" className="text-xl font-semibold tracking-tight">
              Segurança
            </h2>
            <ul className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
              {seguranca.map((s) => (
                <li key={s} className="text-muted-foreground">
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 border-t px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <span>Centerline · GRC · Tanilo Barbosa</span>
        <span className="font-mono text-xs">dados sintéticos · ISO/IEC 27001 · NIST CSF 2.0 · LGPD</span>
      </footer>
    </div>
  );
}
