import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";
import { Inicio } from "@/components/app/inicio";
import { InicioVisitante } from "@/components/app/inicio-visitante";
import { carregarInicio, carregarVisitante } from "@/lib/inicio/carregar";
import { hojeISO } from "@/lib/datas";
import { isReadOnlyRole } from "@/lib/rbac";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "./LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Início" };

/** Início por papel (UX-6): cada pessoa vê as próprias tarefas. O RLS filtra tudo o que é lido. */
export default async function PainelPage() {
  const { supabase, userId, name, role } = await requireStaff();
  const hoje = hojeISO();
  const soLeitura = isReadOnlyRole(role);
  // UX-17i2 (página 50): o visitante da demo tem Início própria, com a linha dos módulos.
  if (role === "visitante") {
    const { n, ultimos } = await carregarVisitante(supabase);
    return (
      <AppShell user={{ name, role: ROLE_LABEL[role] ?? role }} logout={<LogoutButton />}>
        <InicioVisitante name={name.split(" ")[0]} n={n} ultimos={ultimos} />
      </AppShell>
    );
  }
  const dados = await carregarInicio(supabase, userId, role, hoje);

  return (
    <AppShell user={{ name, role: role ? (ROLE_LABEL[role] ?? role) : "sem papel" }} logout={<LogoutButton />}>
      <Inicio
        name={name.split(" ")[0]}
        dados={dados}
        hoje={hoje}
        podeCadastrar={role === "admin" || role === "analyst"}
        soLeitura={soLeitura}
      />
    </AppShell>
  );
}
