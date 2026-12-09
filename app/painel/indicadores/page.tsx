import Link from "next/link";
import type { Metadata } from "next";
import { Download } from "lucide-react";
import { AppShell } from "@/components/app/app-shell";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IndicatorStatusBadge } from "@/components/indicators/status-badge";
import {
  PRIVACY_BLOCKS,
  PRIVACY_OBJECTIVE,
  canSeeIndicatorDetail,
  formatTarget,
  formatValue,
  type IndicatorRow,
} from "@/lib/indicators/privacy";
import { ROLE_LABEL } from "@/lib/vendors/labels";
import { requireStaff } from "@/lib/vendors/session";
import { LogoutButton } from "../LogoutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Indicadores" };

export default async function IndicadoresPage() {
  const { supabase, name, role } = await requireStaff();
  // O banco calcula, aplica o escopo do papel e grava a foto do dia (migração 043).
  const { data, error } = await supabase.rpc("privacy_indicators");
  const rows = (data ?? []) as IndicatorRow[];
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const detail = canSeeIndicatorDetail(role);
  const scope = rows[0]?.scope;
  const refDate = rows[0]?.ref_date;

  return (
    <AppShell active="/painel/indicadores" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Breadcrumbs items={[{ label: "Indicadores" }]} />
            <h1 className="text-2xl font-semibold tracking-tight">Indicadores de Privacidade</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Calculados pelo banco a partir do ROPA, da triagem de RIPD, do cadastro de fornecedores e do registro de riscos.
              Cada indicador segue uma ficha (ISO/IEC 27004 e NIST SP 800-55) com fórmula, meta e responsável.
              {scope === "minhas_areas" && " Você vê só as áreas e os fornecedores do seu escopo."}
              {!detail && rows.length > 0 && " Seu papel vê os números agregados, sem a lista de itens."}
            </p>
          </div>
          {rows.length > 0 && (
            <a
              href="/painel/indicadores/csv"
              className={buttonVariants({ variant: "outline", size: "sm" })}
              download
            >
              <Download aria-hidden /> Exportar CSV dos números
            </a>
          )}
        </div>

        {error ? (
          // Tolerância a erro (ISO 9241-110): diz o que aconteceu e o que fazer, sem expor o erro do banco.
          <Card role="alert" className="p-5 text-sm">
            Não foi possível calcular os indicadores agora. Recarregue a página; se continuar, confira se o seu acesso está ativo em
            Áreas e pessoas ou fale com o admin.
          </Card>
        ) : (
          PRIVACY_BLOCKS.map((block) => (
            <section key={block.id} aria-labelledby={`bloco-${block.id}`} className="space-y-3">
              <div>
                <h2 id={`bloco-${block.id}`} className="text-lg font-semibold tracking-tight">{block.title}</h2>
                <p className="text-sm text-muted-foreground">{block.hint}</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {block.codes.map((code) => {
                  const r = byCode.get(code);
                  if (!r) return null;
                  const v = formatValue(r);
                  return (
                    <Card key={code} className="flex flex-col gap-3 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-xs text-muted-foreground">{r.code}</p>
                          <h3 className="font-medium leading-snug">{r.name}</h3>
                        </div>
                        <IndicatorStatusBadge status={r.status} />
                      </div>
                      <div>
                        <p className="text-3xl font-semibold tabular-nums">{v.main}</p>
                        {v.sub && <p className="text-xs text-muted-foreground">{v.sub}</p>}
                      </div>
                      <p className="text-sm text-muted-foreground">{PRIVACY_OBJECTIVE[code]}</p>
                      <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-1 border-t pt-3 text-xs">
                        <dt className="text-muted-foreground">Meta</dt>
                        <dd className="text-right">{formatTarget(r)}</dd>
                        {r.critical_value !== null && (
                          <>
                            <dt className="text-muted-foreground">Recorte crítico</dt>
                            <dd className="text-right tabular-nums">{r.critical_value}</dd>
                          </>
                        )}
                      </dl>
                      {detail && (
                        <Link
                          href={`/painel/indicadores/${code}`}
                          className="rounded-sm text-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          Ver itens<span className="sr-only"> de {r.code}, {r.name}</span>
                        </Link>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          ))
        )}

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
