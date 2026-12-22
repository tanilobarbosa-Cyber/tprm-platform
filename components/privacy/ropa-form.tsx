"use client";

import { useActionState, useState } from "react";
import { CircleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import {
  CHILDREN_HINT,
  DATA_CATEGORIES,
  DATA_SUBJECTS,
  LEGAL_BASES,
  LEGAL_BASIS_HINTS,
  ROPA_STATUS,
  type RopaFormState,
  type RopaValues,
} from "@/lib/privacy/ropa";

const SENSITIVE = ["saude", "biometria", "outros_sensiveis"];

/**
 * One form for create and edit (analyst and Encarregado only). When the database refuses, the
 * action returns the typed values and the error, so the form comes back filled in. The hints are
 * guidance; the LGPD rules that can be checked objectively are enforced by the database guard.
 */
export function RopaForm({
  action,
  areas,
  values,
  submitLabel,
}: {
  action: (state: RopaFormState, fd: FormData) => Promise<RopaFormState>;
  areas: { id: string; name: string }[];
  values?: RopaValues;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = state.values ?? values;
  const editing = !!values;
  // key forces the uncontrolled fields to take the returned values after a refusal.
  const key = state.values ? JSON.stringify(state.values) : "initial";
  return (
    <form action={formAction} className="space-y-5" key={key}>
      {state.error && (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <span>Não salvo: {state.error.slice(0, 300)}</span>
        </Alert>
      )}
      <Fields v={v} areas={areas} editing={editing} />
      <Button type="submit" disabled={pending}>{pending ? "Salvando..." : submitLabel}</Button>
    </form>
  );
}

function Fields({ v, areas, editing }: { v?: RopaValues; areas: { id: string; name: string }[]; editing: boolean }) {
  const [basis, setBasis] = useState(v?.legal_basis ?? "");
  const [categories, setCategories] = useState<string[]>(v?.data_categories ?? []);
  const [subjects, setSubjects] = useState<string[]>(v?.data_subjects ?? []);
  const sensitive = categories.some((c) => SENSITIVE.includes(c));
  const children = subjects.includes("criancas");
  const toggle = (list: string[], k: string, on: boolean) => (on ? [...list, k] : list.filter((x) => x !== k));
  const hint = basis in LEGAL_BASIS_HINTS ? LEGAL_BASIS_HINTS[basis as keyof typeof LEGAL_BASES] : null;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="name">Nome da operação</Label>
          <Input id="name" name="name" required minLength={3} maxLength={200} defaultValue={v?.name} placeholder="Ex.: Folha de pagamento" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="purpose">Finalidade</Label>
          <Textarea id="purpose" name="purpose" required minLength={10} maxLength={2000} defaultValue={v?.purpose}
            placeholder="Para que o dado é usado, de forma específica e explícita. Se a base for obrigação legal, cite a norma." />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="legal_basis">Base legal</Label>
          <Select id="legal_basis" name="legal_basis" required value={basis} onChange={(e) => setBasis(e.target.value)}
            aria-describedby="legal_basis_hint">
            <option value="" disabled>Escolha</option>
            {Object.entries(LEGAL_BASES).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </Select>
          {hint && <p id="legal_basis_hint" className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {basis === "legitimo_interesse" && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="lia_ref">Teste de balanceamento (referência)</Label>
            <Input id="lia_ref" name="lia_ref" maxLength={200} defaultValue={v?.lia_ref ?? ""} aria-describedby="lia_ref_hint"
              placeholder="Ex.: LIA-2026-007 v1, aprovado pelo Encarregado em 10/12/2026" />
            <p id="lia_ref_hint" className="text-xs text-muted-foreground">
              Onde está o teste que pesa o interesse da empresa contra os direitos do titular (LGPD art. 10; guia da ANPD). Só a referência, sem dado de pessoa.
            </p>
          </div>
        )}
        {basis === "consentimento" && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="consent_evidence">Coleta e revogação do consentimento</Label>
            <Textarea id="consent_evidence" name="consent_evidence" maxLength={500} defaultValue={v?.consent_evidence ?? ""}
              aria-describedby="consent_evidence_hint"
              placeholder="Ex.: caixa de aceite no cadastro, com registro de data e versão do termo; revogação em Conta > Privacidade." />
            <p id="consent_evidence_hint" className="text-xs text-muted-foreground">
              Como a empresa prova o aceite e como o titular revoga com a mesma facilidade (LGPD art. 8º). Só a descrição, sem dado de pessoa.
            </p>
          </div>
        )}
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
              <input type="checkbox" name="data_subjects" value={k} checked={subjects.includes(k)}
                onChange={(e) => setSubjects(toggle(subjects, k, e.target.checked))} className="size-4" />
              {label}
            </label>
          ))}
        </div>
        {children && <p className="text-xs text-muted-foreground">{CHILDREN_HINT}</p>}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Categorias de dados (pelo menos uma)</legend>
        <p className="text-xs text-muted-foreground">
          Marcar uma categoria sensível muda as bases legais aceitas. O sistema marca sozinho &quot;dado sensível&quot; e &quot;criança ou adolescente&quot;.
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {Object.entries(DATA_CATEGORIES).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="data_categories" value={k} checked={categories.includes(k)}
                onChange={(e) => setCategories(toggle(categories, k, e.target.checked))} className="size-4" />
              {label}
            </label>
          ))}
        </div>
        {sensitive && (
          <p className="text-xs text-muted-foreground">
            Dado sensível (art. 11): não aceita execução de contrato, legítimo interesse nem proteção do crédito.
          </p>
        )}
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
        {editing && (
          <div className="space-y-1.5">
            <Label htmlFor="status">Status</Label>
            <Select id="status" name="status" defaultValue={v?.status ?? "ativa"}>
              {Object.entries(ROPA_STATUS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </Select>
          </div>
        )}
      </div>
    </>
  );
}
