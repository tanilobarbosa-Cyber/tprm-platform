import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { DATA_CATEGORIES, DATA_SUBJECTS, LEGAL_BASES, ROPA_STATUS } from "@/lib/privacy/ropa";

export type RopaValues = {
  name: string;
  purpose: string;
  legal_basis: string;
  area_id: string;
  data_subjects: string[];
  data_categories: string[];
  retention: string;
  international_transfer: boolean;
  transfer_countries: string | null;
  security_measures: string | null;
  status: string;
};

/**
 * One form for create and edit (analyst and Encarregado only). Plain HTML, no client JS:
 * the LGPD rules (sensitive data, transfer, lists) are checked again by the database guard.
 */
export function RopaForm({
  action,
  areas,
  values,
  submitLabel,
}: {
  action: (fd: FormData) => Promise<void>;
  areas: { id: string; name: string }[];
  values?: RopaValues;
  submitLabel: string;
}) {
  const v = values;
  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="name">Nome da operação</Label>
          <Input id="name" name="name" required minLength={3} maxLength={200} defaultValue={v?.name} placeholder="Ex.: Folha de pagamento" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="purpose">Finalidade</Label>
          <Textarea id="purpose" name="purpose" required minLength={10} maxLength={2000} defaultValue={v?.purpose}
            placeholder="Para que o dado é usado, de forma específica e explícita." />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="legal_basis">Base legal</Label>
          <Select id="legal_basis" name="legal_basis" required defaultValue={v?.legal_basis ?? ""}>
            <option value="" disabled>Escolha</option>
            {Object.entries(LEGAL_BASES).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="area_id">Área responsável</Label>
          <Select id="area_id" name="area_id" required defaultValue={v?.area_id ?? ""}>
            <option value="" disabled>Escolha</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Titulares (pelo menos um)</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {Object.entries(DATA_SUBJECTS).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="data_subjects" value={k} defaultChecked={v?.data_subjects.includes(k)} className="size-4" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Categorias de dados (pelo menos uma)</legend>
        <p className="text-xs text-muted-foreground">
          Marcar uma categoria sensível muda as bases legais aceitas. O sistema marca sozinho &quot;dado sensível&quot; e &quot;criança ou adolescente&quot;.
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {Object.entries(DATA_CATEGORIES).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="data_categories" value={k} defaultChecked={v?.data_categories.includes(k)} className="size-4" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="retention">Retenção</Label>
          <Input id="retention" name="retention" required minLength={3} maxLength={500} defaultValue={v?.retention}
            placeholder="Ex.: 5 anos após o fim do contrato" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="transfer_countries">Países da transferência internacional</Label>
          <Input id="transfer_countries" name="transfer_countries" maxLength={300} defaultValue={v?.transfer_countries ?? ""}
            placeholder="Só se houver transferência" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="international_transfer" defaultChecked={v?.international_transfer} className="size-4" />
            Há transferência internacional
          </label>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="security_measures">Medidas de segurança (resumo)</Label>
          <Textarea id="security_measures" name="security_measures" maxLength={2000} defaultValue={v?.security_measures ?? ""}
            placeholder="Ex.: acesso por perfil com MFA, criptografia em repouso, trilha de auditoria." />
        </div>
        {v && (
          <div className="space-y-1.5">
            <Label htmlFor="status">Status</Label>
            <Select id="status" name="status" defaultValue={v.status}>
              {Object.entries(ROPA_STATUS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </Select>
          </div>
        )}
      </div>

      <Button type="submit">{submitLabel}</Button>
    </form>
  );
}
