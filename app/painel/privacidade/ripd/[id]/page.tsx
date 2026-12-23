import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { Check, Minus } from "lucide-react";
import { RipdEditor } from "@/components/privacy/ripd-editor";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { RIPD_GENERAL, RIPD_RESULT, RIPD_SPECIFIC, RIPD_STATUS, canConcludeRipd, canFillRipd } from "@/lib/privacy/ripd";
import { explicacao } from "@/lib/privacy/ripd-lista";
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
  const { data } = await supabase.from("ripd_screenings").select("*, business_areas(name, manager_id)").eq("id", id).maybeSingle();
  // RLS: other area or a role that does not read RIPD looks the same as not existing.
  if (!data) notFound();
  const s = data as unknown as Screening;
  const draft = s.status === "rascunho";
  const yes = (k: keyof typeof RIPD_GENERAL | keyof typeof RIPD_SPECIFIC) => (s[k] ? "Sim" : "Não");

  const criterios = {
    g_large_scale: s.g_large_scale,
    g_significant_effect: s.g_significant_effect,
    s_new_technology: s.s_new_technology,
    s_public_monitoring: s.s_public_monitoring,
    s_automated_decision: s.s_automated_decision,
    s_sensitive_or_vulnerable: s.s_sensitive_or_vulnerable,
  };
  const r = explicacao(criterios);

  // Critérios só para ler: quem não edita o rascunho e toda triagem concluída.
  const leitura = (
    <Card className="space-y-4 p-5 text-sm">
      {[
        ["Critérios gerais", RIPD_GENERAL],
        ["Critérios específicos", RIPD_SPECIFIC],
      ].map(([t, grupo]) => (
        <div key={t as string} className="border-b pb-4 last:border-0">
          <h2 className="mb-2 font-semibold">{t as string}</h2>
          <ul className="space-y-1.5">
            {Object.entries(grupo as typeof RIPD_GENERAL | typeof RIPD_SPECIFIC).map(([k, c]) => (
              <li key={k} className="flex items-start gap-2">
                {s[k as keyof typeof criterios] ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-primary-text" aria-hidden="true" />
                ) : (
                  <Minus className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span>
                  {c.label}
                  <span className="sr-only">: {yes(k as keyof typeof criterios)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div>
        <h2 className="mb-1 font-semibold">Justificativa</h2>
        <p className="whitespace-pre-line">{s.justification}</p>
      </div>
    </Card>
  );

  return (
    <AppShell active="/painel/privacidade/ripd" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <Breadcrumbs items={[{ label: "Triagens de RIPD", href: "/painel/privacidade/ripd" }, { label: s.code }]} />
          <h1 className="text-2xl font-semibold tracking-tight">{s.activity_name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Triagem {s.code}. Área: {s.business_areas?.name ?? "sem área"}.{" "}
            {canSeeRopa(role) && (
              <Link href={`/painel/privacidade/ropa/${s.activity_id}`} className="text-primary-text underline underline-offset-2">
                Abrir a operação {s.activity_code}
              </Link>
            )}
          </p>
        </div>

        <FlashMessage ok={sp.ok} />

        {draft ? (
          <RipdEditor
            action={updateScreening.bind(null, s.id)}
            values={{ ...criterios, justification: s.justification }}
            podeEditar={canFillRipd(role)}
            leitura={leitura}
          />
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
            {leitura}
            <Card className="space-y-4 p-5">
              <div>
                <p className="text-xs text-muted-foreground">Resultado</p>
                <h2 className="text-2xl font-semibold">{s.result === "alto_risco" ? "Alto risco" : "Não é alto risco"}</h2>
                <p className="mt-2 text-sm">{r.texto}</p>
              </div>
              <div className="border-t pt-4 text-sm">
                <h3 className="font-medium">Parecer do Encarregado</h3>
                <p className="text-xs text-muted-foreground">
                  Concluída em {s.concluded_at ? dia(s.concluded_at) : "data não registrada"}. O parecer fica na trilha.
                </p>
                <p className="mt-2 whitespace-pre-line">{s.dpo_opinion}</p>
              </div>
              {s.risk_id && (
                <Link href={`/painel/riscos/${s.risk_id}`} className={buttonVariants({ variant: "outline" })}>
                  Ver o risco aberto
                </Link>
              )}
            </Card>
          </div>
        )}

        {draft && canConcludeRipd(role) && (
          <Card className="p-5">
            <h2 className="mb-1 font-semibold">Concluir com parecer do Encarregado</h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Salve o rascunho antes, se mudou algum critério. Depois de concluída, a triagem não muda (abre-se outra).{" "}
              {s.result === "alto_risco"
                ? `Resultado alto risco: o banco abre um risco de privacidade no registro, com ${s.business_areas?.manager_id ? "o gestor da área" : "o gestor da área (defina-o em Áreas e pessoas antes)"} como dono.`
                : "Sem alto risco: nenhum risco é aberto."}
            </p>
            <ActionForm action={concludeScreening.bind(null, s.id)} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="opinion">Parecer</Label>
                <Textarea
                  id="opinion"
                  name="opinion"
                  required
                  minLength={20}
                  maxLength={3000}
                  placeholder="Ex.: alto risco por dado de saúde de toda a base; elaborar RIPD antes de renovar o contrato."
                />
              </div>
              {s.result === "alto_risco" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="likelihood">Probabilidade do risco (1 a 5)</Label>
                    <Select id="likelihood" name="likelihood" required defaultValue="3">
                      {SCALE.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="impact">Impacto do risco (1 a 5)</Label>
                    <Select id="impact" name="impact" required defaultValue="4">
                      {SCALE.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              )}
              <Button type="submit">Concluir triagem</Button>
            </ActionForm>
          </Card>
        )}

        {draft && !canConcludeRipd(role) && (
          <p className="text-sm text-muted-foreground">
            Rascunho: só o Encarregado conclui a triagem, com parecer. Ele vê este rascunho na aba Para concluir.
          </p>
        )}
      </div>
    </AppShell>
  );
}
