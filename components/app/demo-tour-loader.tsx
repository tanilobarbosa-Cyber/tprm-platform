import { createClient } from "@/lib/supabase/server";
import { DemoTour } from "@/components/app/demo-tour";
import { TOUR_VENDOR, buildTourSteps, montarCaso, type LinhaCaso } from "@/lib/demo/tour";

/**
 * Acha o caso do tour pelo nome (os ids das cargas mudam) numa consulta só, pela RLS de quem está
 * vendo. O que não existir vira a lista do módulo. Só linhas da demo (is_demo).
 */
export async function DemoTourLoader({ visitante }: { visitante: boolean }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vendors")
    .select(
      "id, vendor_decisions(id, assessment_id, status, computed_verdict, final_score, is_exception, decided_at, exception_valid_until, assessments(answer_reviews(verdict))), vendor_risks(id, status, residual_score), processing_activity_vendors(activity_id, ended_at)",
    )
    .eq("is_demo", true)
    .eq("name", TOUR_VENDOR)
    .limit(1)
    .maybeSingle();
  if (error) console.error("[tour]", error.message);
  const caso = montarCaso(data as unknown as LinhaCaso | null);
  return <DemoTour steps={buildTourSteps(caso)} caso={caso} visitante={visitante} />;
}
