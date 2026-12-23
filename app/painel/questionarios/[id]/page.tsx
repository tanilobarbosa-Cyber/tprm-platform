import { loadAssessmentContacts } from "@/lib/vendors/assessment-contacts";
import { Breadcrumbs } from "@/components/app/breadcrumbs";
import { BackLink } from "@/components/app/back-link";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/app-shell";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { FlashMessage } from "@/components/vendors/flash";
import { CoverageBars, type Coverage } from "@/components/library/coverage";
import { QuemResponde } from "@/components/questionarios/quem-responde";
import { BaixarPdf } from "@/components/questionarios/baixar-pdf";
import { requireStaff } from "@/lib/vendors/session";
import { ASSESSMENT_STATUS, DOMAIN, ROLE_LABEL, SOLUTION_TYPES } from "@/lib/vendors/labels";
import { PRAZO_MINIMO, arquivoDaPergunta, prazoSugerido, somarDias } from "@/lib/questionarios/enviar";
import { LogoutButton } from "../../LogoutButton";
import { createAndSendAssessment } from "../../avaliacoes/actions";
import { dia } from "@/lib/datas";
import { ActionForm, BotaoEnviar } from "@/components/ui/action-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questionário" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Item = {
  position: number;
  code: string;
  domain: string;
  title: string;
  question: string;
  evidence_hint: string | null;
  mandatory_effect: string | null;
  weight: number;
  refs: string[];
};

/** Perguntas mostradas no quadro antes de "Ver as N perguntas" (página 20). */
const PRIMEIRAS = 4;

/**
 * Enviar questionário (UX-17f3, página 20): quem responde, prazo e envio num clique,
 * ao lado das perguntas congeladas. "Baixar em PDF" imprime a tela sem o menu.
 */
export default async function QuestionarioPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const { supabase, name, role } = await requireStaff();

  const { data: q } = await supabase.from("questionnaires").select("*").eq("id", id).maybeSingle();
  if (!q) notFound();
  const [{ data: it }, { data: cov }, { data: v }, { data: ct }] = await Promise.all([
    supabase.from("questionnaire_items").select("*").eq("questionnaire_id", id).order("position"),
    supabase.rpc("questionnaire_coverage", { p_questionnaire: id }),
    q.vendor_id ? supabase.from("vendors").select("id, name, tier").eq("id", q.vendor_id).maybeSingle() : Promise.resolve({ data: null }),
    // Contatos do fornecedor: só analista, admin e Encarregado leem (038); para os outros vem vazio.
    q.vendor_id
      ? supabase.from("vendor_contacts").select("id, name, email").eq("vendor_id", q.vendor_id).eq("active", true).order("name")
      : Promise.resolve({ data: [] }),
  ]);
  const items = (it ?? []) as Item[];
  const vendor = v as { id: string; name: string; tier: number | null } | null;
  const contatos = (ct ?? []) as { id: string; name: string; email: string }[];
  const staff = role === "admin" || role === "analyst";
  const { data: vendorList } = q.vendor_id ? { data: null } : await supabase.from("vendors").select("id, name").order("name");
  const { data: sent } = await supabase.from("assessments").select("id, status, due_date").eq("questionnaire_id", id);
  // Contato (039): só analista, admin e Encarregado; os demais veem "Avaliação N".
  const sentContacts = await loadAssessmentContacts(
    supabase,
    role,
    ((sent ?? []) as { id: string }[]).map((s) => s.id),
  );
  const agora = new Date();
  // Fornecedor mais exigente hoje que o questionário: o banco recusa o envio (assessments_guard, 054).
  const tierVelho = !!(vendor?.tier && q.tier && vendor.tier < q.tier);
  const prazo = prazoSugerido(vendor?.tier ?? q.tier ?? null, agora);
  const minDue = somarDias(agora, PRAZO_MINIMO);
  const domains = Object.keys(DOMAIN).filter((d) => items.some((i) => i.domain === d));
  const linha = (i: Item) => (
    <tr key={i.position} className="border-b last:border-0 align-top">
      <td className="py-2.5 pr-3">{i.question}</td>
      <td className="py-2.5 pr-3 text-muted-foreground">{DOMAIN[i.domain]}</td>
      <td className={i.mandatory_effect ? "py-2.5 font-semibold" : "py-2.5"}>{arquivoDaPergunta(i)}</td>
    </tr>
  );

  return (
    <AppShell active="/painel/questionarios" user={{ name, role: role ? ROLE_LABEL[role] : "sem papel" }} logout={<LogoutButton />}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <BackLink href="/painel/questionarios?aba=criados" label="Voltar para questionários" />
          <Breadcrumbs items={[{ label: "Questionários", href: "/painel/questionarios" }, { label: q.name }]} />
          <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">{q.name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {[
                  `${items.length} perguntas`,
                  vendor ? `Fornecedor: ${vendor.name}` : "Sem fornecedor",
                  q.tier ? `Feito para Tier ${q.tier}` : "todos os tiers",
                  q.solution_type ? SOLUTION_TYPES[q.solution_type as keyof typeof SOLUTION_TYPES] : null,
                ]
                  .filter(Boolean)
                  .map((t) => String(t).replace(/\.$/, "")) // "S.A." não vira "S.A.."
                  .join(". ")}
                . Criado em {dia(q.created_at)}.
              </p>
            </div>
            <BaixarPdf />
          </div>
        </div>

        <FlashMessage ok={sp.ok} />

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] [&>*]:min-w-0">
          {staff ? (
            <Card className="h-fit p-5 print:hidden">
              <h2 className="text-lg font-semibold">Enviar ao fornecedor</h2>
              {tierVelho && vendor ? (
                // O banco recusa a avaliação (assessments_guard, 054): em vez de um botão que daria erro, o caminho certo.
                <div className="mt-4 space-y-4">
                  <Alert variant="warning" className="text-sm">
                    Este questionário foi feito para o Tier {q.tier}, mas {vendor.name} está hoje no Tier {vendor.tier}. Ele não pode ser
                    enviado, porque deixaria de fora controles exigidos no Tier {vendor.tier}.
                  </Alert>
                  <Link href={`/painel/questionarios/montar?fornecedor=${vendor.id}`} className={buttonVariants({ className: "w-full" })}>
                    Montar questionário para o Tier {vendor.tier}
                  </Link>
                </div>
              ) : (
                <ActionForm action={createAndSendAssessment.bind(null, id)} className="mt-4 space-y-4">
                  {q.vendor_id ? (
                    <input type="hidden" name="vendor_id" value={q.vendor_id} />
                  ) : (
                    <div className="space-y-1.5">
                      <Label htmlFor="vendor_id">Fornecedor</Label>
                      <Select id="vendor_id" name="vendor_id" required defaultValue="" data-aviso="Escolha o fornecedor.">
                        <option value="" disabled>
                          Escolha
                        </option>
                        {((vendorList ?? []) as { id: string; name: string }[]).map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}
                  <QuemResponde contatos={contatos} />
                  {vendor && contatos.length === 0 ? (
                    <p className="-mt-2 text-xs text-muted-foreground">
                      {vendor.name} não tem contato ativo na ficha.{" "}
                      <Link href={`/painel/fornecedores/${vendor.id}?aba=contatos`} className="text-primary underline underline-offset-4">
                        Cadastrar contato
                      </Link>{" "}
                      ou informe outra pessoa.
                    </p>
                  ) : null}
                  <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                    <div className="space-y-1.5">
                      <Label htmlFor="due">Prazo</Label>
                      <Input id="due" name="due_date" type="date" required min={minDue} defaultValue={prazo.data} />
                      <p className="text-xs text-muted-foreground">
                        {vendor?.tier
                          ? `Sugestão pelo Tier ${vendor.tier} do fornecedor: ${prazo.dias} dias.`
                          : q.tier
                            ? `Sugestão pelo Tier ${q.tier}: ${prazo.dias} dias.`
                            : `Sugestão para questionário sem tier: ${prazo.dias} dias.`}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <p className="text-sm font-medium">Lembretes</p>
                      <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm">7, 3 e 1 dia antes</p>
                      {/* generate_due_reminders (012) roda quando o contato abre o portal; "Cobrar" (089) avisa na hora. */}
                      <p className="text-xs text-muted-foreground">
                        Avisos de prazo quando o contato abre o portal. Em Avaliações, &quot;Cobrar&quot; avisa na hora.
                      </p>
                    </div>
                  </div>
                  <BotaoEnviar className="w-full" enviando="Enviando...">
                    Enviar questionário
                  </BotaoEnviar>
                  <p className="text-xs text-muted-foreground">
                    O contato recebe um convite para entrar com código no e-mail. As perguntas ficam congeladas depois do envio.
                  </p>
                </ActionForm>
              )}
              {(sent ?? []).length > 0 && (
                <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
                  Já enviado:{" "}
                  {((sent ?? []) as { id: string; status: string }[]).map((s, n) => (
                    <span key={s.id}>
                      {n > 0 && " · "}
                      <Link href={`/painel/avaliacoes/${s.id}`} className="text-primary hover:underline">
                        {sentContacts.get(s.id)?.contact_name ?? `Avaliação ${n + 1}`} (
                        {(ASSESSMENT_STATUS[s.status as keyof typeof ASSESSMENT_STATUS] ?? s.status).toLowerCase()})
                      </Link>
                    </span>
                  ))}
                </p>
              )}
            </Card>
          ) : (
            <Card className="h-fit p-5 print:hidden">
              <h2 className="text-lg font-semibold">Cobertura por norma</h2>
              <div className="mt-4">
                <CoverageBars rows={(cov ?? []) as Coverage[]} />
              </div>
            </Card>
          )}

          <Card className="rola-x relative overflow-x-auto p-5">
            <h2 className="text-lg font-semibold">Perguntas</h2>
            {/* Na impressão sai só a lista completa (abaixo), sem repetir as primeiras. */}
            <table className={items.length > PRIMEIRAS ? "mt-3 w-full text-sm print:hidden" : "mt-3 w-full text-sm"}>
              <caption className="sr-only">Perguntas do questionário</caption>
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Pergunta
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Assunto
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Arquivo
                  </th>
                </tr>
              </thead>
              <tbody>{items.slice(0, PRIMEIRAS).map(linha)}</tbody>
            </table>
            {items.length > PRIMEIRAS && (
              <details className="mt-2 print:[&>div]:block" open={sp.todas === "1"}>
                <summary className="cursor-pointer text-sm font-medium text-primary underline print:hidden">
                  Ver as {items.length} perguntas
                </summary>
                <div className="mt-3 space-y-5">
                  {domains.map((d) => (
                    <section key={d}>
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{DOMAIN[d]}</h3>
                      <ol className="mt-2 space-y-3">
                        {items
                          .filter((i) => i.domain === d)
                          .map((i) => (
                            <li key={i.position} className="border-b pb-3 last:border-0">
                              <p className="text-sm">
                                <span className="mr-1 tabular-nums text-muted-foreground">{i.position}.</span>
                                {i.question}
                                {i.mandatory_effect && <span className="ml-1 text-xs font-semibold">· Obrigatória</span>}
                              </p>
                              {i.evidence_hint && (
                                <p className="mt-1 text-xs text-muted-foreground">Evidência esperada: {i.evidence_hint}</p>
                              )}
                              <p className="mt-1 flex flex-wrap gap-1">
                                {i.refs.map((r) => (
                                  <span key={r} className="rounded border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                                    {r}
                                  </span>
                                ))}
                              </p>
                            </li>
                          ))}
                      </ol>
                    </section>
                  ))}
                </div>
              </details>
            )}
            {staff && (
              <details className="mt-4 border-t pt-3 print:hidden">
                <summary className="cursor-pointer text-sm font-medium">Cobertura por norma</summary>
                <div className="mt-3">
                  <CoverageBars rows={(cov ?? []) as Coverage[]} />
                </div>
              </details>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
