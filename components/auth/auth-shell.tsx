import Link from "next/link";
import { Brand } from "@/components/brand";
import { LinhaCenterline } from "@/components/marca/linha";

/**
 * Moldura das telas de entrada (equipe, fornecedor, visitante, código e MFA).
 * Painel da esquerda com a identidade Centerline (mockup aprovado em 20/12/2026 e página 46
 * do desenho): a linha com riscos e privacidade no centro e o texto "GRC em uma linha".
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand-panel p-10 text-brand-panel-foreground lg:flex">
        <Link href="/" className="relative w-fit rounded-md">
          <Brand />
        </Link>
        <LinhaCenterline className="relative max-w-md" />
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">GRC em uma linha.</h2>
          <p className="mt-3 text-brand-panel-foreground/75">
            Terceiros, privacidade e riscos com a mesma régua, a mesma alçada e a mesma trilha.
          </p>
          <p className="mt-10 font-mono text-xs text-brand-panel-foreground/60">
            dados sintéticos · ISO/IEC 27001 · NIST CSF 2.0 · LGPD
          </p>
        </div>
      </aside>
      <main className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-md">
          <Link href="/" className="mb-8 inline-flex rounded-md lg:hidden">
            <Brand />
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
