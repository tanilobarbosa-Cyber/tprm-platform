import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Três portas de entrada com o mesmo visual (página 46 do desenho, UX-15d).
 * Cada porta é uma página própria; a atual leva aria-current="page".
 */
const PORTAS = [
  { id: "equipe", href: "/login", titulo: "Equipe", detalhe: "e-mail e senha" },
  { id: "fornecedor", href: "/fornecedor/entrar", titulo: "Fornecedor", detalhe: "código por e-mail" },
  { id: "visitante", href: "/visitante/entrar", titulo: "Visitante", detalhe: "convite da demo" },
] as const;

export type Porta = (typeof PORTAS)[number]["id"];

export function PortasDeEntrada({ atual }: { atual: Porta }) {
  return (
    <nav aria-label="Como você vai acessar?" className="mb-8">
      <p className="mb-2 text-sm text-muted-foreground">Como você vai acessar?</p>
      <ul className="grid grid-cols-3 gap-2">
        {PORTAS.map((p) => {
          const ativa = p.id === atual;
          return (
            <li key={p.id} className="min-w-0">
              <Link
                href={p.href}
                aria-current={ativa ? "page" : undefined}
                className={cn(
                  "block h-full rounded-lg border px-3 py-2.5 text-left transition-colors hover:border-primary",
                  ativa ? "border-2 border-primary bg-primary/10" : "bg-card",
                )}
              >
                <span className="block text-sm font-semibold">{p.titulo}</span>
                <span className={cn("block text-xs", ativa ? "text-foreground" : "text-muted-foreground")}>{p.detalhe}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
