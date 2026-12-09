import type { createClient } from "@/lib/supabase/server";
import { canReadVendorContacts } from "@/lib/rbac";

type Supabase = Awaited<ReturnType<typeof createClient>>;
export type AssessmentContact = { contact_name: string; contact_email: string };

/**
 * Contato de cada avaliação (migração 039). As colunas não são lidas direto: só a função
 * `assessment_contacts()` devolve, e só para analista, admin e Encarregado. Para os demais
 * papéis nem chama o banco e devolve um mapa vazio.
 */
export async function loadAssessmentContacts(supabase: Supabase, role: string | null, ids: string[]) {
  const map = new Map<string, AssessmentContact>();
  if (!ids.length || !canReadVendorContacts(role)) return map;
  const { data } = await supabase.rpc("assessment_contacts", { p_ids: ids });
  for (const r of (data ?? []) as ({ id: string } & AssessmentContact)[]) map.set(r.id, { contact_name: r.contact_name, contact_email: r.contact_email });
  return map;
}
