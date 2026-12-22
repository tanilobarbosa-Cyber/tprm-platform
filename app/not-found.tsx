import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/brand";
import { NaoEncontrada } from "@/components/app/nao-encontrada";

export const metadata: Metadata = { title: "Página não encontrada" };

/** 404 fora do painel (UX-5, item 28; desenho, p. 54). */
export default function NaoEncontradaPublica() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center border-b bg-card px-4 sm:px-6">
        <Link href="/" className="rounded-md">
          <Brand className="text-sm" />
        </Link>
      </header>
      <main id="conteudo" className="flex-1 p-4 sm:p-8">
        <NaoEncontrada inicio="/" />
      </main>
    </div>
  );
}
