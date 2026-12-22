import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { RipdCriteriaFields } from "@/components/privacy/ripd-criteria";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { RIPD_GENERAL, RIPD_RESULT, RIPD_SPECIFIC, RIPD_STATUS, canConcludeRipd, canFillRipd } from "@/lib/privacy/ripd";
import { canSeeRopa } from "@/lib/privacy/ropa";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../../../LogoutButton";
import { concludeScreening, updateScreening } from "../actions";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Triagem de RIPD" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Screening = Record<keyof typeof RIPD_GENERAL | keyof typeof RIPD_SPECIFIC, boolean> & {
  id: string;
  code: string;
  activity_id: string;
  activity_code: string;
  activity_name: string;
  justification: string;
  result: keyof typeof RIPD_RESULT;
  status: keyof typeof RIPD_STATUS;
  dpo_opinion: string | null;
  concluded_at: string | null;
  risk_id: string | null;
  created_at: string;
  business_areas: { name: string; manager_id: string | null } | null;
};

const SCALE = [1, 2, 3, 4, 5];

export default async function RipdDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const { supabase, name, role } = await requireStaff();
  const { data } = await supabase
    .from("ripd_screenings")
    .select("*, business_areas(name, manager_id)")
    .eq("id", id)
    .maybeSingle();
  // RLS: other area or a role that does not read RIPD looks the same as not existing.
  if (!data) notFound();
  const s = data as unknown as Screening;
  const draft = s.status === "rascunho";
  const yes = (k: keyof typeof RIPD_GENERAL | keyof typeof RIPD_SPECIFIC) => (s[k] ? "Sim" : "Não");

  return (
    <AppShell active="/painel/privacidade/ripd" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Triagens de RIPD", href: "/painel/privacidade/ripd" }, { label: s.code }]} />
          <h1 className="text-2xl font-semibold tracking-tight">
            <span className="font-mono text-base text-muted-foreground">{s.code}</span> Triagem de RIPD
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Operação{" "}
            {canSeeRopa(role) ? (
              <Link href={`/painel/privacidade/ropa/${s.activity_id}#ripd`} className="text-primary hover:underline">
                {s.activity_code} {s.activity_name}
              </Link>
            ) : (
              <span>{s.activity_code} {s.activity_name}</span>
            )}{" "}
            · Área: {s.business_areas?.name ?? "—"}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant={draft ? "outline" : RIPD_RESULT[s.result].variant}>{draft ? RIPD_STATUS.rascunho : RIPD_STATUS.concluida}</Badge>
            <Badge variant={RIPD_RESULT[s.result].variant}>{RIPD_RESULT[s.result].label}</Badge>
            {s.risk_id && (
              <Link href="/painel/riscos"><Badge variant="warning">Risco aberto no registro</Badge></Link>
            )}
          </div>
        </div>

        <FlashMessage ok={sp.ok} />

        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Critérios (Resolução CD/ANPD nº 2/2022, art. 4º)</h2>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[1fr_auto]">
            {Object.entries(RIPD_GENERAL).map(([k, c]) => (
              <div key={k} className="contents">
                <dt>Geral: {c.label}</dt><dd className="font-medium">{yes(k as keyof typeof RIPD_GENERAL)}</dd>
              </div>
            ))}
            {Object.entries(RIPD_SPECIFIC).map(([k, c]) => (
              <div key={k} className="contents">
                <dt>Específico: {c.label}</dt><dd className="font-medium">{yes(k as keyof typeof RIPD_SPECIFIC)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 whitespace-pre-line text-sm"><span className="text-muted-foreground">Justificativa:</span> {s.justification}</p>
          {s.dpo_opinion && (
            <p className="mt-3 whitespace-pre-line text-sm">
              <span className="text-muted-foreground">Parecer do Encarregado ({s.concluded_at ? dia(s.concluded_at) : ""}):</span>{" "}
              {s.dpo_opinion}
            </p>
          )}
        </Card>

        {draft && canFillRipd(role) && (
          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Editar rascunho</h2>
            <ActionForm action={updateScreening.bind(null, s.id)} className="space-y-4">
              <RipdCriteriaFields values={s} />
              <Button type="submit" variant="outline">Salvar rascunho</Button>
            </ActionForm>
          </Card>
        )}

        {draft && canConcludeRipd(role) && (
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Concluir com parecer do Encarregado</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Depois de concluída, a triagem não muda (abre-se outra). {s.result === "alto_risco"
                ? `Resultado alto risco: o banco abre um risco de privacidade no registro, com ${s.business_areas?.manager_id ? "o gestor da área" : "o gestor da área (defina-o em Áreas e pessoas antes)"} como dono.`
                : "Sem alto risco: nenhum risco é aberto."}
            </p>
            <ActionForm action={concludeScreening.bind(null, s.id)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="opinion">Parecer</Label>
                <Textarea id="opinion" name="opinion" required minLength={20} maxLength={3000}
                  placeholder="Ex.: alto risco por dado de saúde de toda a base; elaborar RIPD antes de renovar o contrato." />
              </div>
              {s.result === "alto_risco" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="likelihood">Probabilidade do risco (1 a 5)</Label>
                    <Select id="likelihood" name="likelihood" required defaultValue="3">
                      {SCALE.map((n) => <option key={n} value={n}>{n}</option>)}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="impact">Impacto do risco (1 a 5)</Label>
                    <Select id="impact" name="impact" required defaultValue="4">
                      {SCALE.map((n) => <option key={n} value={n}>{n}</option>)}
                    </Select>
                  </div>
                </div>
              )}
              <Button type="submit">Concluir triagem</Button>
            </ActionForm>
          </Card>
        )}

        {draft && !canConcludeRipd(role) && (
          <p className="text-sm text-muted-foreground">Rascunho: só o Encarregado conclui a triagem, com parecer.</p>
        )}
      </div>
    </AppShell>
  );
}
