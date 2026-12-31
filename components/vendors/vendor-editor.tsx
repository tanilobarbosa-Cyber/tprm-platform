"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Abas } from "@/components/ui/abas";
import { ActionForm } from "@/components/ui/action-form";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { CRITICALITY, INTEGRATION_ANSWERS, INTEGRATION_SCENARIOS, REG_FLAGS, SOLUTION_TYPES, STATUS } from "@/lib/vendors/labels";
import { mesmoCnpj, TIER_EXIGE, tierPrevia } from "@/lib/vendors/cadastro";
import { mudancas, OPCOES_EDICAO, seContradiz, tierDaEdicao, type RespostasTier } from "@/lib/vendors/edicao";
import type { VendorValues } from "@/components/vendors/vendor-form";

/**
 * Editar fornecedor (UX-17d, página 14 do desenho): três abas (Dados e acesso, Identificação,
 * Dependência do negócio) num só formulário, e ao lado "O que vai mudar".
 *
 * - Só o que mudou na classificação aparece no quadro, com o tier de antes e o de depois.
 * - Se o tier muda, o quadro diz o que o tier novo exige e o motivo vira obrigatório. O banco
 *   confere de novo (migração 090) e o motivo fica na trilha junto com o tier antigo e o novo.
 * - Se o tier cai, o botão vira "Pedir ao CISO" (R3, migração 100): o tier só muda com a aprovação.
 * - As abas fechadas continuam no formulário (hidden): o envio leva tudo. Campo obrigatório vazio
 *   numa aba fechada abre a aba dele antes do aviso do navegador.
 */
const CAMPOS_TIER = ["t_data_type", "t_access_level", "t_volume", "t_business_crit", "integration_answer_analyst"] as const;

function ler(form: HTMLFormElement | null): RespostasTier {
  if (!form) return {};
  const fd = new FormData(form);
  const s = (k: string) => (fd.get(k) as string | null) || null;
  return {
    t_data_type: s("t_data_type"),
    t_access_level: s("t_access_level"),
    t_business_crit: s("t_business_crit"),
    t_volume: s("t_volume"),
    integration_answer_analyst: s("integration_answer_analyst"),
    integration_essential: fd.get("integration_essential") === "on",
    integration_scenarios: fd.getAll("integration_scenarios") as string[],
  };
}

export function VendorEditor({
  action,
  values,
  areas,
  existentes,
  vendorId,
}: {
  action: (fd: FormData) => Promise<void>;
  values: VendorValues;
  areas: { id: string; name: string }[];
  existentes: { id: string; name: string; synthetic_tax_id: string | null }[];
  vendorId: string;
}) {
  const v = (k: string) => (values[k] as string | null | undefined) ?? "";
  const antes: RespostasTier = {
    ...Object.fromEntries(CAMPOS_TIER.map((k) => [k, (values[k] as string | null) || null])),
    integration_essential: values.integration_essential === true,
    integration_scenarios: Array.isArray(values.integration_scenarios) ? (values.integration_scenarios as string[]) : [],
  };
  const tierGravado = typeof values.tier === "number" ? values.tier : Number(values.tier) || null;

  const caixa = useRef<HTMLDivElement>(null);
  const [agora, setAgora] = useState<RespostasTier>(antes);
  const [cnpj, setCnpj] = useState(v("synthetic_tax_id"));
  const cnpjs = mesmoCnpj(cnpj, existentes, vendorId);
  const [escala, setEscala] = useState(values.c_sensitive_at_scale === true);
  const atualizar = useCallback(() => {
    const form = caixa.current?.querySelector("form") ?? null;
    setAgora(ler(form));
    setEscala(!!form?.querySelector<HTMLInputElement>('[name="c_sensitive_at_scale"]')?.checked);
  }, []);
  useEffect(atualizar, [atualizar]);

  const lista = mudancas(antes, agora);
  const tier = tierDaEdicao(tierGravado, tierPrevia(antes).tier, tierPrevia(agora).tier);
  const contradiz = seContradiz({ t_data_type: agora.t_data_type, c_sensitive_at_scale: escala });

  // Campo obrigatório numa aba fechada: abre a aba antes do aviso do navegador.
  const abrirAbaDoCampo = (e: FormEvent<HTMLDivElement>) => {
    const painel = (e.target as HTMLElement).closest<HTMLElement>("[data-aba-painel]");
    if (painel?.hidden) document.getElementById(`aba-${painel.dataset.abaPainel}`)?.click();
  };

  const radios = (name: keyof typeof OPCOES_EDICAO, legenda: string, dica?: string) => (
    <fieldset className="min-w-0 space-y-2" aria-describedby={dica ? `${name}-dica` : undefined}>
      <legend className="text-sm font-medium">{legenda}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {Object.entries(OPCOES_EDICAO[name]).map(([k, l]) => (
          <label
            key={k}
            className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
          >
            <input type="radio" name={name} value={k} defaultChecked={v(name) === k} className="size-4 accent-primary" />
            {l}
          </label>
        ))}
      </div>
      {dica && (
        <p id={`${name}-dica`} className="text-xs text-muted-foreground">
          {dica}
        </p>
      )}
    </fieldset>
  );

  const dadosEAcesso = (
    <Card className="space-y-5 p-5">
      {radios("t_data_type", "Que dado pessoal ele trata?", "Sensível inclui dado de saúde, biometria e dado de criança.")}
      {radios("t_access_level", "Ele acessa nossos sistemas?", "Recebe dados por API ou arquivo é \"Só recebe dados\". Acesso lógico ou privilegiado é \"Acessa nossos sistemas\".")}
      {radios("t_volume", "Quantas pessoas?")}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="integration_answer_analyst">Como se integra</Label>
          <Select id="integration_answer_analyst" name="integration_answer_analyst" defaultValue={v("integration_answer_analyst")}>
            <option value="">Não respondido</option>
            {Object.entries(INTEGRATION_ANSWERS).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="area_id">Área que contrata</Label>
          <Select id="area_id" name="area_id" defaultValue={v("area_id")}>
            <option value="">Sem área</option>
            {areas.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
        </div>
      </div>
      <details className="rounded-md border p-3 text-sm" open={antes.integration_answer_analyst === "sim"}>
        <summary className="cursor-pointer font-medium">Cenários de integração (se &quot;sim&quot;)</summary>
        <div className="mt-3 space-y-3">
          <label className="flex items-start gap-2">
            <input type="checkbox" name="integration_essential" defaultChecked={values.integration_essential === true} className="mt-0.5 size-4" />
            A integração é essencial para o processo (com acesso lógico, força no mínimo Tier 2)
          </label>
          <fieldset className="min-w-0 space-y-2">
            <legend className="text-sm text-muted-foreground">O pior cenário define o nível de acesso.</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(INTEGRATION_SCENARIOS).map(([k, l]) => (
                <label key={k} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    name="integration_scenarios"
                    value={k}
                    defaultChecked={Array.isArray(values.integration_scenarios) && values.integration_scenarios.includes(k)}
                    className="mt-0.5 size-4"
                  />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </details>
      {values.integration_divergent === true && (
        <Alert variant="warning" className="space-y-2">
          <p>
            O fornecedor respondeu &quot;{INTEGRATION_ANSWERS[v("integration_answer_vendor") as keyof typeof INTEGRATION_ANSWERS] ?? "sem resposta"}&quot;.
            Enquanto houver divergência, vale &quot;sim&quot;. Para manter o &quot;não&quot;, registre por quê (fica na trilha de auditoria).
          </p>
          <Label htmlFor="integration_override_reason">Por que vale o &quot;não&quot; (mínimo 10 caracteres)</Label>
          <textarea
            id="integration_override_reason"
            name="integration_override_reason"
            defaultValue={v("integration_override_reason")}
            maxLength={1000}
            rows={2}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
        </Alert>
      )}
    </Card>
  );

  const identificacao = (
    <Card className="grid gap-4 p-5 sm:grid-cols-2">
      <Campo id="name" label="Nome (fictício)" required defaultValue={v("name")} maxLength={200} />
      <Campo
        id="synthetic_tax_id"
        label="CNPJ fictício"
        placeholder="00.000.000/0001-00"
        pattern="[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}"
        defaultValue={v("synthetic_tax_id")}
        onChange={(e) => setCnpj(e.target.value)}
      />
      <p role="status" className={cnpjs.length > 0 ? "text-sm sm:col-span-2" : "sr-only"}>
        {cnpjs.length > 0 && `CNPJ já usado por ${cnpjs.map((e) => e.name).join(", ")}. Confira se não é o mesmo fornecedor.`}
      </p>
      <Campo id="service_category" label="Categoria do serviço" required defaultValue={v("service_category")} maxLength={100} />
      <div className="space-y-2">
        <Label htmlFor="solution_type">Tipo de solução</Label>
        <Select id="solution_type" name="solution_type" defaultValue={v("solution_type")}>
          <option value="">Selecione</option>
          {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </Select>
      </div>
      <Campo id="contact_email" label="E-mail de contato" type="email" placeholder="contato@example.com" defaultValue={v("contact_email")} />
      <div className="space-y-2">
        <Label htmlFor="status">Status no ciclo de vida</Label>
        <Select id="status" name="status" defaultValue={v("status") || "planejado"} aria-describedby="status-dica">
          {Object.entries(STATUS).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </Select>
        <p id="status-dica" className="text-xs text-muted-foreground">
          &quot;Em contratação&quot; e &quot;Ativo&quot; exigem decisão vigente, não vetada e dentro da validade.
        </p>
      </div>
    </Card>
  );

  const dependencia = (
    <Card className="space-y-5 p-5">
      {radios("t_business_crit", "Quanto o negócio depende dele?")}
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium">Critérios de criticidade</legend>
        <p className="text-xs text-muted-foreground">
          O sistema sugere &quot;crítico&quot; com processo essencial e mais um item, ou com exigência regulatória. A confirmação é feita
          na ficha do fornecedor, com justificativa.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(CRITICALITY).map(([k, l]) => (
            <label key={k} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name={k} defaultChecked={values[k] === true} className="mt-0.5 size-4" />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium">O que ele toca de regulação</legend>
        <p className="text-xs text-muted-foreground">Cada marcação puxa as normas do setor no questionário (ex.: dados de cartão puxa o PCI DSS).</p>
        <div className="grid gap-2 sm:grid-cols-2">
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
        </div>
      </fieldset>
    </Card>
  );

  const novo = tier.novo;
  return (
    <div ref={caixa} onChange={atualizar} onInvalidCapture={abrirAbaDoCampo}>
      <ActionForm action={action} className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] [&>*]:min-w-0">
        <Abas
          label="Partes do cadastro"
          inicial="dados"
          abas={[
            { id: "dados", label: "Dados e acesso" },
            { id: "identificacao", label: "Identificação" },
            { id: "dependencia", label: "Dependência do negócio" },
          ]}
          paineis={{ dados: dadosEAcesso, identificacao, dependencia }}
        />
        <Card className="space-y-4 p-5 lg:sticky lg:top-4 lg:mt-12" aria-labelledby="o-que-muda">
          <h2 id="o-que-muda" className="text-lg font-semibold">O que vai mudar</h2>
          <div aria-live="polite" className="space-y-4">
            {lista.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nada mudou na classificação até agora.</p>
            ) : (
              <dl className="space-y-3 text-sm">
                {lista.map((m) => (
                  <div key={m.campo}>
                    <dt className="text-xs text-muted-foreground">{m.campo}</dt>
                    <dd className="font-medium">
                      {m.de} para {m.para}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {tier.atual !== null && (
              <dl className="text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Tier</dt>
                  <dd className="font-semibold">{tier.muda ? `Tier ${tier.atual} para Tier ${novo}` : `Continua Tier ${tier.atual}`}</dd>
                </div>
              </dl>
            )}
            {tier.muda && novo && (
              <div className="border-t pt-4">
                <h3 className="text-sm font-semibold">O Tier {novo} exige</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  {TIER_EXIGE[novo].map((x) => (
                    <li key={x}>{values.is_critical === true && x.startsWith("Reavaliação") ? "Reavaliação todo ano, porque o fornecedor é crítico" : x}</li>
                  ))}
                </ul>
              </div>
            )}
            {tier.desce && (
              <Alert variant="warning">
                O tier cai, então o CISO decide. As respostas que definem o tier ficam como estão até ele aprovar; o resto da edição é salvo agora.
              </Alert>
            )}
            {contradiz && (
              <Alert variant="warning">
                As respostas se contradizem: &quot;{CRITICALITY.c_sensitive_at_scale}&quot; está marcado em Dependência do negócio, mas o tipo de dado não é Sensível. Corrija uma das duas para salvar.
              </Alert>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="change_reason">
              Motivo da mudança{tier.muda ? <span className="text-destructive"> *</span> : <span className="font-normal text-muted-foreground"> (opcional)</span>}
            </Label>
            <textarea
              id="change_reason"
              name="change_reason"
              required={tier.muda}
              minLength={tier.muda ? 10 : undefined}
              maxLength={tier.desce ? 450 : 500}
              rows={3}
              aria-describedby="change_reason-dica"
              // Aviso próprio em português (components/app/validacao-pt.tsx lê o data-aviso).
              data-aviso="Escreva o motivo da mudança de tier, com no mínimo 10 caracteres."
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
            <p id="change_reason-dica" className="text-xs text-muted-foreground">
              {tier.muda ? "Obrigatório quando o tier muda, com no mínimo 10 caracteres. Fica na trilha de auditoria." : "Fica na trilha de auditoria."}
            </p>
          </div>
          <Button type="submit" className="w-full">
            {tier.desce ? "Salvar e pedir ao CISO" : tier.muda && novo ? `Salvar e mudar para Tier ${novo}` : "Salvar alterações"}
          </Button>
          <Link href={`/painel/fornecedores/${vendorId}`} className={buttonVariants({ variant: "outline", className: "w-full" })}>
            Cancelar
          </Link>
        </Card>
      </ActionForm>
    </div>
  );
}

function Campo({ id, label, ...props }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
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
