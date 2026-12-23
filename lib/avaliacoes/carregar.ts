import type { createClient } from "@/lib/supabase/server";
import { effectiveStatus } from "@/lib/vendors/labels";
import { abaDaAvaliacao, nomeConfere, prazoConfere, type AbaAvaliacao } from "@/lib/avaliacoes/lista";

type Supa = Awaited<ReturnType<typeof createClient>>;

export type LinhaAvaliacao = {
  id: string;
  vendor_id: string;
  fornecedor: string;
  tier: number | null;
  questionario_id: string;
  questionario: string;
  respondidas: number;
  total: number;
  due_date: string;
  eff: string;
  sent_at: string | null;
  first_opened_at: string | null;
  submitted_at: string | null;
  reminded_at: string | null;
  aba: AbaAvaliacao;
};

export type FiltrosAvaliacao = { q?: string; tier?: string; questionario?: string; prazo?: string };

/**
 * Avaliações com fornecedor, questionário e quanto já foi respondido (UX-17c).
 * Usado pela tela e pelo CSV, com os mesmos filtros. A RLS limita ao escopo de quem pede.
 */
export async function carregarAvaliacoes(supabase: Supa, f: FiltrosAvaliacao, hoje: string) {
  const { data } = await supabase
    .from("assessments")
    .select("id, questionnaire_id, vendor_id, due_date, status, sent_at, first_opened_at, submitted_at, reminded_at")
    .order("due_date");
  const all = (data ?? []) as {
    id: string;
    questionnaire_id: string;
    vendor_id: string;
    due_date: string;
    status: string;
    sent_at: string | null;
    first_opened_at: string | null;
    submitted_at: string | null;
    reminded_at: string | null;
  }[];
  const ids = all.map((a) => a.id);
  const qids = [...new Set(all.map((a) => a.questionnaire_id))];
  const vids = [...new Set(all.map((a) => a.vendor_id))];
  const [{ data: ans }, { data: items }, { data: vendors }, { data: qs }] = ids.length
    ? await Promise.all([
        supabase.from("assessment_answers").select("assessment_id").in("assessment_id", ids),
        supabase.from("questionnaire_items").select("questionnaire_id").in("questionnaire_id", qids),
        supabase.from("vendors").select("id, name, tier").in("id", vids),
        supabase.from("questionnaires").select("id, name").in("id", qids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

  const respondidas = new Map<string, number>();
  for (const x of (ans ?? []) as { assessment_id: string }[]) respondidas.set(x.assessment_id, (respondidas.get(x.assessment_id) ?? 0) + 1);
  const totais = new Map<string, number>();
  for (const x of (items ?? []) as { questionnaire_id: string }[]) totais.set(x.questionnaire_id, (totais.get(x.questionnaire_id) ?? 0) + 1);
  const vendor = new Map(((vendors ?? []) as { id: string; name: string; tier: number | null }[]).map((v) => [v.id, v]));
  const qnome = new Map(((qs ?? []) as { id: string; name: string }[]).map((q) => [q.id, q.name]));

  const todas: LinhaAvaliacao[] = all.map((a) => {
    const eff = effectiveStatus(a.status, a.due_date, hoje);
    const v = vendor.get(a.vendor_id);
    return {
      id: a.id,
      vendor_id: a.vendor_id,
      fornecedor: v?.name ?? "–",
      tier: v?.tier ?? null,
      questionario_id: a.questionnaire_id,
      questionario: qnome.get(a.questionnaire_id) ?? "–",
      respondidas: respondidas.get(a.id) ?? 0,
      total: totais.get(a.questionnaire_id) ?? 0,
      due_date: a.due_date,
      eff,
      sent_at: a.sent_at,
      first_opened_at: a.first_opened_at,
      submitted_at: a.submitted_at,
      reminded_at: a.reminded_at,
      aba: abaDaAvaliacao(eff),
    };
  });

  const filtradas = todas.filter(
    (r) =>
      nomeConfere(f.q, r.fornecedor) &&
      (!f.tier || String(r.tier ?? "") === f.tier) &&
      (!f.questionario || r.questionario_id === f.questionario) &&
      prazoConfere(f.prazo, r.eff, r.due_date, hoje),
  );
  const questionarios = [...qnome.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  return { todas, filtradas, questionarios };
}
