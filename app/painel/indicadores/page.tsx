import type { Metadata } from "next";
import { Download } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IndicatorCard } from "@/components/indicators/indicator-card";
import { INDICATOR_GROUPS, canSeeDetail, type IndicatorRow } from "@/lib/indicators/catalog";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Indicadores" };

export default async function IndicadoresPage() {
  const { supabase, name, role } = await requireStaff();
  // O banco calcula, aplica o escopo do papel e grava a foto do dia (migrações 043 e 045).
  const [priv, core] = await Promise.all([supabase.rpc("privacy_indicators"), supabase.rpc("tprm_risk_indicators")]);
  const failed = { privacidade: !!priv.error, tprm: !!core.error, riscos: !!core.error };
  const rows = [...((priv.data ?? []) as IndicatorRow[]), ...((core.data ?? []) as IndicatorRow[])];
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const scope = rows[0]?.scope;
  const refDate = rows[0]?.ref_date;
  const privacyNumbersOnly = rows.length > 0 && !canSeeDetail("PRIV-01", role);

  return (
    <AppShell active="/painel/indicadores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Indicadores" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Indicadores</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              KPIs e KRIs de Privacidade, TPRM e do núcleo de Riscos, calculados pelo banco. Cada indicador segue uma ficha
              (ISO/IEC 27004 e NIST SP 800-55) com fórmula, meta e responsável.
              {scope === "minhas_areas" && " Você vê só as áreas, os fornecedores e os riscos do seu escopo."}
              {privacyNumbersOnly && " Em Privacidade, seu papel vê os números agregados, sem a lista de itens."}
            </p>
          </div>
          {rows.length > 0 && (
            <a href="/painel/indicadores/csv" className={buttonVariants({ variant: "outline", size: "sm" })} download>
              <Download aria-hidden /> Exportar CSV dos números
            </a>
          )}
        </div>

        {/* Atalhos para os grupos: a página é longa (30 indicadores). */}
        <nav aria-label="Grupos de indicadores" className="flex flex-wrap gap-2">
          {INDICATOR_GROUPS.map((g) => (
            <a key={g.id} href={`#grupo-${g.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {g.title}
            </a>
          ))}
        </nav>

        {INDICATOR_GROUPS.map((group) => (
          <section key={group.id} id={`grupo-${group.id}`} aria-labelledby={`titulo-${group.id}`} className="scroll-mt-6 space-y-5">
            <h2 id={`titulo-${group.id}`} className="border-b pb-2 text-xl font-semibold tracking-tight">{group.title}</h2>
            {failed[group.id] ? (
              // Tolerância a erro (ISO 9241-110): diz o que aconteceu e o que fazer, sem expor o erro do banco.
              <Card role="alert" className="p-5 text-sm">
                Não foi possível calcular os indicadores de {group.title} agora. Recarregue a página; se continuar, confira se o seu
                acesso está ativo em Áreas e pessoas ou fale com o admin.
              </Card>
            ) : (
              group.blocks.map((block) => (
                <div key={block.id} role="group" aria-labelledby={`bloco-${block.id}`} className="space-y-3">
                  <div>
                    <h3 id={`bloco-${block.id}`} className="text-lg font-semibold tracking-tight">{block.title}</h3>
                    <p className="text-sm text-muted-foreground">{block.hint}</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {block.codes.map((code) => {
                      const r = byCode.get(code);
                      return r ? <IndicatorCard key={code} row={r} detail={canSeeDetail(code, role)} /> : null;
                    })}
                  </div>
                </div>
              ))
            )}
          </section>
        ))}

        {refDate && (
          <p className="text-xs text-muted-foreground">
            Data de referência: {new Date(`${refDate}T12:00:00`).toLocaleDateString("pt-BR")} (horário de Brasília). A foto diária
            da empresa inteira é gravada na primeira leitura do dia e não pode ser alterada. Fórmulas, metas e normas em{" "}
            <a
              href="https://github.com/tanilobarbosa-Cyber/tprm-platform/blob/main/docs/propostas/indicadores-privacidade.md"
              className="text-primary hover:underline"
              target="_blank"
              rel="noreferrer"
            >
              docs/propostas/indicadores-privacidade.md
            </a>
            .
          </p>
        )}
      </div>
    </AppShell>
  );
}
