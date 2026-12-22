import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { BackLink } from "@/components/app/back-link";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/action-form";
import { FlashMessage } from "@/components/vendors/flash";
import { requireStaff } from "@/lib/vendors/session";
import { LEVEL_LABEL, ROLE_LABEL } from "@/lib/vendors/labels";
import { ehEquipeTprm } from "@/lib/vendors/achados";
import { LogoutButton } from "../../LogoutButton";
import { novoAchado } from "../actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Novo achado" };

/** Novo achado manual a partir da lista (UX-9). Só a equipe de TPRM; o banco recusa os demais (008). */
export default async function NovoAchadoPage() {
  const { supabase, name, role } = await requireStaff();
  if (!ehEquipeTprm(role)) redirect("/painel/achados");
  const { data: vendors } = await supabase.from("vendors").select("id, name").neq("status", "encerrado").order("name").limit(1000);

  return (
    <AppShell active="/painel/achados" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <BackLink href="/painel/achados" label="Voltar para achados e planos" />
          <Breadcrumbs items={[{ label: "Achados e planos", href: "/painel/achados" }, { label: "Novo achado" }]} />
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Novo achado</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Para o que não veio do questionário (reunião, evidência, notícia). O prazo vem do SLA da severidade. Use só dados sintéticos.
          </p>
        </div>
        <FlashMessage />
        <Card className="p-5">
          <ActionForm action={novoAchado} className="grid gap-4 sm:grid-cols-[1fr_12rem]">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="vendor_id">Fornecedor</Label>
              <Select id="vendor_id" name="vendor_id" required defaultValue="">
                <option value="" disabled>
                  Escolha o fornecedor
                </option>
                {(vendors ?? []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="finding-title">Achado</Label>
              <Input id="finding-title" name="title" required minLength={3} maxLength={200} placeholder="Ex.: backup sem teste de restauração" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="finding-severity">Severidade</Label>
              <Select id="finding-severity" name="severity" defaultValue="medio">
                {Object.entries(LEVEL_LABEL).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="finding-description">Descrição (opcional)</Label>
              <Textarea id="finding-description" name="description" maxLength={2000} />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit">Registrar achado</Button>
            </div>
          </ActionForm>
        </Card>
      </div>
    </AppShell>
  );
}
