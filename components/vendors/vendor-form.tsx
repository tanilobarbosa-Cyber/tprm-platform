import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { CRITICALITY, REG_FLAGS, SOLUTION_TYPES, STATUS, TIERING } from "@/lib/vendors/labels";

export type VendorValues = Partial<Record<string, string | boolean | string[] | null>>;

export function VendorForm({
  action,
  values = {},
  submitLabel,
  showDemo,
  areas,
}: {
  action: (fd: FormData) => Promise<void>;
  values?: VendorValues;
  submitLabel: string;
  showDemo?: boolean;
  areas: { id: string; name: string }[];
}) {
  const v = (k: string) => (values[k] as string | null | undefined) ?? "";
  return (
    <form action={action} className="space-y-6">
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">Dados do fornecedor</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="name" label="Nome (fictício)" required defaultValue={v("name")} maxLength={200} />
          <Field
            id="synthetic_tax_id"
            label="CNPJ fictício"
            placeholder="00.000.000/0001-00"
            pattern="[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}"
            defaultValue={v("synthetic_tax_id")}
          />
          <Field id="service_category" label="Categoria do serviço" required defaultValue={v("service_category")} maxLength={100} />
          <div className="space-y-2">
            <Label htmlFor="solution_type">Tipo de solução</Label>
            <Select id="solution_type" name="solution_type" defaultValue={v("solution_type")}>
              <option value="">Selecione</option>
              {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="area_id">Área contratante</Label>
            <Select id="area_id" name="area_id" defaultValue={v("area_id")}>
              <option value="">Sem área</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </Select>
            <p className="text-xs text-muted-foreground">Sem dono definido, o gestor da área vira o dono de negócio.</p>
          </div>
          <Field id="contact_email" label="E-mail de contato" type="email" placeholder="contato@example.com" defaultValue={v("contact_email")} />
          <div className="space-y-2">
            <Label htmlFor="status">Status no ciclo de vida</Label>
            <Select id="status" name="status" defaultValue={v("status") || "planejado"}>
              {Object.entries(STATUS).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </div>
          {showDemo && (
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" name="is_demo" defaultChecked className="size-4" />
              Fornecedor de demonstração (só aceita e-mail @example.com)
            </label>
          )}
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Tiering: risco inerente</h2>
          <p className="text-sm text-muted-foreground">O tier e a data da próxima reavaliação são calculados pelo banco.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {(Object.keys(TIERING) as (keyof typeof TIERING)[]).map((key) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={key}>{TIERING[key].label}</Label>
              <Select id={key} name={key} defaultValue={v(key)}>
                <option value="">Não respondido</option>
                {Object.entries(TIERING[key].options).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Criticidade: dependência do negócio</h2>
          <p className="text-sm text-muted-foreground">
            O sistema sugere &quot;crítico&quot; com processo essencial e mais um item, ou com exigência regulatória. A confirmação é
            feita por uma pessoa, com justificativa, na página do fornecedor.
          </p>
        </div>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Critérios de criticidade</legend>
          {Object.entries(CRITICALITY).map(([k, l]) => (
            <label key={k} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name={k} defaultChecked={values[k] === true} className="mt-0.5 size-4" />
              {l}
            </label>
          ))}
        </fieldset>
      </Card>

      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold">Regulação: o que o fornecedor toca</h2>
          <p className="text-sm text-muted-foreground">
            Cada marcação puxa as normas do setor no questionário (ex.: dados de cartão puxa o PCI DSS).
          </p>
        </div>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Marcações regulatórias</legend>
          {Object.entries(REG_FLAGS).map(([k, l]) => (
            <label key={k} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="reg_flags"
                value={k}
                defaultChecked={Array.isArray(values.reg_flags) && values.reg_flags.includes(k)}
                className="mt-0.5 size-4"
              />
              {l}
            </label>
          ))}
        </fieldset>
      </Card>

      <div className="flex justify-end">
        <Button type="submit">{submitLabel}</Button>
      </div>
    </form>
  );
}

function Field({ id, label, ...props }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {props.required && <span className="text-destructive"> *</span>}
      </Label>
      <Input id={id} name={id} {...props} />
    </div>
  );
}
