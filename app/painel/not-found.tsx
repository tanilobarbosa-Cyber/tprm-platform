import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { NaoEncontrada } from "@/components/app/nao-encontrada";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "./LogoutButton";

export const metadata: Metadata = { title: "Página não encontrada" };

/** 404 dentro do painel, com o menu (UX-5, item 28) e nenhum item marcado (active=""). Fora de sessão, requireStaff leva ao login. */
export default async function PainelNaoEncontrada() {
  const { name, role } = await requireStaff();
  return (
    <AppShell active="" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <NaoEncontrada inicio="/painel" />
    </AppShell>
  );
}
