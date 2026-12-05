import Link from "next/link";
import { FileCheck2, Fingerprint, ScrollText } from "lucide-react";
import { Brand } from "@/components/brand";

const points = [
  { icon: Fingerprint, title: "MFA obrigatório", text: "Senha e app autenticador em toda sessão." },
  { icon: ScrollText, title: "Trilha de auditoria", text: "Cada decisão registrada, sem edição nem exclusão." },
  { icon: FileCheck2, title: "Dados sintéticos", text: "Ambiente de portfólio, sem dados reais." },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand-panel p-10 text-brand-panel-foreground lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-primary/25 blur-3xl"
        />
        <Link href="/" className="relative w-fit rounded-md">
          <Brand />
        </Link>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Gestão de risco de terceiros, do cadastro ao offboarding.
          </h2>
          <p className="mt-3 text-brand-panel-foreground/75">
            Plataforma em construção: inventário e tiering, perfil de risco com rating externo, evidências com IA e revisão humana, privacidade (LGPD) e indicadores, sobre uma biblioteca de controles multi-framework.
          </p>
          <ul className="mt-8 space-y-5">
            {points.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="block text-sm text-brand-panel-foreground/70">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-panel-foreground/60">
          Projeto de portfólio · dados sintéticos · ISO 27001 · NIST CSF · CIS · LGPD · e outros
        </p>
      </aside>
      <main className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-8 inline-flex rounded-md lg:hidden">
            <Brand />
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
