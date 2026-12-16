import { createClient } from "@/lib/supabase/server";
import { DemoTour } from "@/components/app/demo-tour";
import { TOUR_OFFBOARDING_VENDOR, TOUR_XI_VENDOR, buildTourSteps } from "@/lib/demo/tour";

/**
 * Resolves the demo vendors of the tour by name (seed ids are generated, not fixed) and renders
 * the tour. Read only, through RLS: if the person cannot see a vendor, the step falls back to the
 * vendor list. Only demo rows (is_demo) are looked up.
 */
export async function DemoTourLoader({ autoStart }: { autoStart: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("vendors")
    .select("id, name")
    .eq("is_demo", true)
    .in("name", [TOUR_XI_VENDOR, TOUR_OFFBOARDING_VENDOR]);
  const idOf = (name: string) => data?.find((v) => v.name === name)?.id ?? null;
  const steps = buildTourSteps({ xi: idOf(TOUR_XI_VENDOR), offboarding: idOf(TOUR_OFFBOARDING_VENDOR) });
  return <DemoTour steps={steps} autoStart={autoStart} />;
}
