import Link from "next/link";
import { Card } from "@/components/ui/card";

/** UX-5, item 28 (desenho, p. 54): o mesmo texto no painel, com menu, e fora dele. */
export function NaoEncontrada({ inicio }: { inicio: string }) {
  return (
    <Card className="mx-auto max-w-xl p-6">
      <p className="text-xs text-muted-foreground">Página não encontrada</p>
      <h1 className="mt-1 text-xl font-semibold tracking-tight">Este endereço não existe</h1>
      <p className="mt-2 text-sm text-muted-foreground">O link pode estar incompleto ou o registro mudou de lugar.</p>
      <Link
        href={inicio}
        className="mt-5 inline-flex h-10 items-center rounded-md border border-input bg-card px-4 text-sm font-medium hover:bg-accent"
      >
        Ir para o início
      </Link>
    </Card>
  );
}
