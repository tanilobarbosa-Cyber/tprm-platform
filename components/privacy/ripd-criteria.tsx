import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/field";
import { RIPD_GENERAL, RIPD_SPECIFIC } from "@/lib/privacy/ripd";

type Values = Partial<Record<keyof typeof RIPD_GENERAL | keyof typeof RIPD_SPECIFIC, boolean>> & { justification?: string };

/**
 * Criteria of the RIPD screening (Resolução CD/ANPD nº 2/2022, art. 4º), plain HTML.
 * The result is calculated by the database; when the ROPA says the operation has sensitive or
 * children's data, criterion (d) comes checked and the database refuses to uncheck it.
 */
export function RipdCriteriaFields({ values, forcedSensitive = false }: { values?: Values; forcedSensitive?: boolean }) {
  const box = (k: keyof Values, label: string, hint: string, forced = false) => (
    <label key={k} className="flex items-start gap-2 text-sm">
      <input type="checkbox" name={k} defaultChecked={forced || Boolean(values?.[k])} className="mt-0.5 size-4 shrink-0" />
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">
          {hint}
          {forced && " Esta operação tem dado sensível ou de criança no ROPA."}
        </span>
      </span>
    </label>
  );
  return (
    <div className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Critérios gerais (pelo menos um)</legend>
        {Object.entries(RIPD_GENERAL).map(([k, c]) => box(k as keyof Values, c.label, c.hint))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Critérios específicos (pelo menos um)</legend>
        {Object.entries(RIPD_SPECIFIC).map(([k, c]) =>
          box(k as keyof Values, c.label, c.hint, k === "s_sensitive_or_vulnerable" && forcedSensitive),
        )}
      </fieldset>
      <p className="text-xs text-muted-foreground">
        Alto risco = pelo menos um geral <strong>e</strong> pelo menos um específico. O sistema calcula o resultado; ninguém escolhe à mão.
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="justification">Justificativa</Label>
        <Textarea id="justification" name="justification" required minLength={20} maxLength={3000} defaultValue={values?.justification}
          placeholder="Por que cada critério foi marcado ou não. Ex.: atinge todos os colaboradores; não há decisão automatizada." />
      </div>
    </div>
  );
}
