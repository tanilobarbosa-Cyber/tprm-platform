import Link from "next/link";
import { LEVEL_CLASS, LEVEL_LABEL, RISK_CATEGORIES, ROLE_LABEL } from "@/lib/vendors/labels";
import { conflitoTexto, situacaoDoRisco, type QuadroDecisao, type RiscoPrivacidade } from "@/lib/vendors/quadro-decisao";
import { dia } from "@/lib/datas";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

const ABERTOS_NA_TELA = 5;

/**
 * O que quem decide ou assina precisa ver do fornecedor inteiro, e não só da última avaliação
 * (099, regra R2): recusas anteriores, riscos acima do limite, respostas que contradizem o cadastro
 * ou a ROPA e todos os achados abertos. Serve para o quadro de agora e para a foto da decisão.
 */
export function DecisionContext({ q, vendorId, nivel = "h3", foto = false }: { q: QuadroDecisao; vendorId: string; nivel?: "h3" | "h4"; foto?: boolean }) {
  const H = nivel;
  const caixa = "rounded-md border border-warning/40 bg-warning/5 p-3";
  const primeiros = q.findings.slice(0, ABERTOS_NA_TELA);
  const resto = q.findings.slice(ABERTOS_NA_TELA);
  const antigos = q.findings.filter((f) => !f.current).length;
  return (
    <div className="space-y-3 text-sm">
      {q.refusals.length > 0 && (
        <section className={caixa}>
          <H className="font-medium">{q.refusals.length === 1 ? "Já houve 1 recusa nesta avaliação" : `Já houve ${q.refusals.length} recusas nesta avaliação`}</H>
          <ul className="mt-1 space-y-1">
            {q.refusals.map((r) => (
              <li key={r.id} className="break-words">
                {r.at ? dia(r.at) : "–"}, {r.name ?? "pessoa sem nome"}{r.role ? ` · ${ROLE_LABEL[r.role] ?? r.role}` : ""}: {r.note ?? "sem motivo escrito"}
              </li>
            ))}
          </ul>
        </section>
      )}
      {q.risks_above.length > 0 && (
        <section className={caixa}>
          <H className="font-medium">{q.risks_above.length === 1 ? "1 risco aberto acima do limite" : `${q.risks_above.length} riscos abertos acima do limite`}</H>
          <ul className="mt-1 space-y-1">
            {q.risks_above.map((r) => (
              <li key={r.id} className="break-words">
                <Link href={`/painel/riscos/${r.id}`} className="font-medium text-primary-text underline underline-offset-2">{r.title}</Link>
                <span className="text-muted-foreground">
                  {" "}{(RISK_CATEGORIES as Record<string, string>)[r.category] ?? r.category}, nota {r.residual}, limite {r.limit}. {situacaoDoRisco(r, dia)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {q.role_missing && (
        <section className={caixa}>
          <H className="font-medium">Papel no tratamento de dados não definido</H>
          <p className="mt-1 text-muted-foreground">
            O fornecedor trata dado pessoal. <Link href={`/painel/fornecedores/${vendorId}?aba=privacidade#tratamento`} className="text-primary-text underline underline-offset-2">Defina se ele é operador ou controlador</Link> antes de decidir. Sem isso, só dá para vetar.
          </p>
        </section>
      )}
      {(q.privacy_risks?.length ?? 0) > 0 && (
        <section className={caixa}>
          <H className="font-medium">Risco de privacidade nas operações com este fornecedor</H>
          <RiscosDaOperacao itens={q.privacy_risks!} />
          <p className="mt-1 text-muted-foreground">O risco é da operação e tem dono e alçada próprios. É só um aviso: não muda quem assina esta decisão.</p>
        </section>
      )}
      {(q.exit_gaps?.length ?? 0) > 0 && (
        <section className={caixa}>
          <H className="font-medium">Dependência deste fornecedor sem plano de saída</H>
          <ul className="mt-1 space-y-1">
            {q.exit_gaps!.map((r) => (
              <li key={r.id} className="break-words">
                <Link href={`/painel/riscos/${r.id}`} className="font-medium text-primary-text underline underline-offset-2">{r.title}</Link>
                <span className="text-muted-foreground"> Concentração, nota {r.residual}, limite {r.limit}.</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-muted-foreground">
            O limite de concentração só vale com plano de saída.{" "}
            {foto ? "Não havia plano na data da decisão." : <><Link href={`/painel/fornecedores/${vendorId}?aba=resumo#criticidade`} className="text-primary-text underline underline-offset-2">Escreva o plano na ficha</Link> antes de decidir. É só um aviso: não trava a decisão.</>}
          </p>
        </section>
      )}
      {q.conflicts.length > 0 && (
        <section className={caixa}>
          <H className="font-medium">Respostas que não batem com os registros</H>
          <ul className="mt-1 space-y-1">
            {q.conflicts.map((c) => <li key={c.code}>{conflitoTexto(c)}</li>)}
          </ul>
          <p className="mt-1 text-muted-foreground">Confira com o fornecedor ou com o Encarregado antes de decidir. É só um aviso: não trava a decisão.</p>
        </section>
      )}
      <section>
        <H className="font-medium">
          {foto ? "Achados abertos do fornecedor na data" : "Achados abertos do fornecedor"}: <span className="tabular-nums">{q.findings.length}</span>
        </H>
        {q.findings.length === 0 ? (
          <p className="mt-1 text-muted-foreground">Nenhum achado aberto.</p>
        ) : (
          <>
            {antigos > 0 && <p className="mt-1 text-muted-foreground">{antigos === 1 ? "1 veio" : `${antigos} vieram`} de fora desta avaliação.</p>}
            <Lista itens={primeiros} />
            {resto.length > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer font-medium text-primary-text">{resto.length === 1 ? "Ver mais 1 achado" : `Ver mais ${resto.length} achados`}</summary>
                <Lista itens={resto} />
              </details>
            )}
            <p className="mt-2">
              <Link href={`/painel/fornecedores/${vendorId}?aba=achados`} className="text-primary-text underline underline-offset-2">Abrir os achados do fornecedor</Link>
            </p>
          </>
        )}
      </section>
    </div>
  );
}

/** 106: riscos das operações do fornecedor. O nome da operação fica na ficha do risco, para quem pode ver. */
export async function RiscosDaOperacao({ itens }: { itens: RiscoPrivacidade[] }) {
  // O dono de negócio vê o aviso, mas não a ficha do risco de outra área: sem link para não cair em "não encontrado".
  const supabase = await createClient();
  const { data } = await supabase.from("vendor_risks").select("id").in("id", itens.map((r) => r.id));
  const abre = new Set((data ?? []).map((r) => r.id as string));
  return (
    <ul className="mt-1 space-y-1 text-sm">
      {itens.map((r) => (
        <li key={r.id} className="break-words">
          {abre.has(r.id) ? (
            <Link href={`/painel/riscos/${r.id}`} className="font-medium text-primary-text underline underline-offset-2">Risco da operação {r.activity}</Link>
          ) : (
            <span className="font-medium">Risco da operação {r.activity}</span>
          )}
          <span className="text-muted-foreground">
            {" "}Nota {r.residual}{r.limit != null && `, ${r.above ? "acima do" : "dentro do"} limite ${r.limit}`}. {situacaoDoRisco(r, dia)}{r.due && r.status !== "aceito" ? ` Prazo ${dia(r.due)}.` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Lista({ itens }: { itens: QuadroDecisao["findings"] }) {
  return (
    <ul className="mt-2 divide-y">
      {itens.map((f) => (
        <li key={f.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-1.5">
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", LEVEL_CLASS[f.severity])}>{LEVEL_LABEL[f.severity] ?? f.severity}</span>
          <span className="min-w-0 break-words">{f.title}{f.is_blocker && " · bloqueio"}</span>
          <span className="text-muted-foreground">
            até {dia(f.due_date)}, {f.actions === 0 ? "sem ação" : f.actions === 1 ? "1 ação" : `${f.actions} ações`}{f.current ? "" : ", de fora desta avaliação"}
          </span>
        </li>
      ))}
    </ul>
  );
}
