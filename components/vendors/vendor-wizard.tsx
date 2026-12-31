"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { ActionForm } from "@/components/ui/action-form";
import { CRITICALITY, INTEGRATION_SCENARIOS, REG_FLAGS, SOLUTION_TYPES, STATUS } from "@/lib/vendors/labels";
import { mesmoCnpj, parecidos, TIER_EXIGE, tierPrevia, type RespostasTier } from "@/lib/vendors/cadastro";
import { cn } from "@/lib/utils";

const ETAPAS = ["Fornecedor", "Dados e acesso", "Continuidade", "Conferir"] as const;

/**
 * Rascunho do cadastro (página 7: "o que você preencher fica salvo como rascunho").
 * Fica no sessionStorage desta aba: some ao fechar a aba ou ao cadastrar, nunca vai ao servidor
 * nem ao localStorage. Diferente do ActionForm (só memória, 60 s), porque aqui o cadastro tem
 * quatro etapas e recarregar a página não pode apagar tudo. Só dados sintéticos.
 */
const RASCUNHO = "centerline:rascunho-novo-fornecedor";

type Radio = { name: string; legenda: string; opcoes: [string, string][]; dica?: string };

const PERGUNTAS_ACESSO: Radio[] = [
  { name: "t_data_type", legenda: "Que dado pessoal ele vai tratar?", opcoes: [["nenhum", "Nenhum"], ["pessoal", "Pessoal comum"], ["sensivel", "Sensível ou de criança"]] },
  {
    name: "t_access_level",
    legenda: "Que acesso ele vai ter?",
    opcoes: [["nenhum", "Nenhum"], ["dados", "Só recebe dados"], ["logico", "Acessa nossos sistemas"]],
    dica: "Recebe dados por API ou arquivo é \"Só recebe dados\". Acesso lógico ou privilegiado a sistemas é \"Acessa nossos sistemas\".",
  },
  { name: "t_volume", legenda: "Quantas pessoas são afetadas?", opcoes: [["baixo", "Poucas"], ["medio", "Volume médio"], ["alto", "Volume alto"]],
    dica: "Poucas é menos de 1 mil titulares; volume médio, de 1 mil a 100 mil; volume alto, mais de 100 mil.",
  },
  {
    name: "integration_answer_analyst",
    legenda: "O sistema dele se integra ao nosso?",
    opcoes: [["sim", "Sim"], ["nao", "Não"], ["nao_sei", "Ainda não sei"]],
    dica: "Usar o SaaS só pelo navegador, sem ligação com nossos sistemas, é \"Não\". \"Ainda não sei\" deixa o tier provisório até o fornecedor responder.",
  },
];

const PERGUNTA_CRIT: Radio = {
  name: "t_business_crit",
  legenda: "Quanto o negócio depende dele?",
  opcoes: [["baixa", "Pouco"], ["media", "Médio"], ["alta", "Muito: parada afeta a operação"]],
};

function respostas(form: HTMLFormElement): RespostasTier & { name: string; cnpj: string; area: string } {
  const fd = new FormData(form);
  const s = (k: string) => (fd.get(k) as string | null) || null;
  return {
    name: s("name") ?? "",
    cnpj: s("synthetic_tax_id") ?? "",
    area: s("area_id") ?? "",
    t_data_type: s("t_data_type"),
    t_access_level: s("t_access_level"),
    t_business_crit: s("t_business_crit"),
    t_volume: s("t_volume"),
    integration_answer_analyst: s("integration_answer_analyst"),
    integration_essential: fd.get("integration_essential") === "on",
    integration_scenarios: fd.getAll("integration_scenarios") as string[],
  };
}

export function VendorWizard({
  action,
  areas,
  donos,
  existentes,
  showDemo,
}: {
  action: (fd: FormData) => Promise<void>;
  areas: { id: string; name: string; manager_id: string | null }[];
  /** Pessoas ativas com papel de dono de risco: só elas podem ser dono de negócio. */
  donos: { id: string; name: string }[];
  existentes: { id: string; name: string; synthetic_tax_id: string | null }[];
  showDemo?: boolean;
}) {
  // O ActionForm usa a própria ref no <form>; aqui o formulário é achado pelo invólucro.
  const caixa = useRef<HTMLDivElement>(null);
  const form = { get current() { return caixa.current?.querySelector("form") ?? null; } };
  const titulo = useRef<HTMLHeadingElement>(null);
  const [etapa, setEtapa] = useState(0);
  const [r, setR] = useState<RespostasTier & { name: string; cnpj: string; area: string }>({ name: "", cnpj: "", area: "" });
  const [temRascunho, setTemRascunho] = useState(false);
  const previa = tierPrevia(r);
  const iguais = parecidos(r.name, existentes);
  const cnpjs = mesmoCnpj(r.cnpj, existentes);
  // 102: todo fornecedor tem dono. Com gestor na área, ele é o padrão; sem gestor, a escolha é obrigatória.
  const gestorId = areas.find((a) => a.id === r.area)?.manager_id ?? null;
  const gestor = gestorId ? (donos.find((d) => d.id === gestorId)?.name ?? null) : null;

  const atualizar = useCallback((salvar = true) => {
    const f = form.current;
    if (!f) return;
    setR(respostas(f));
    if (!salvar) return;
    const entries: [string, string][] = [];
    for (const [k, v] of new FormData(f).entries()) if (typeof v === "string") entries.push([k, v]);
    try {
      sessionStorage.setItem(RASCUNHO, JSON.stringify({ etapa, entries }));
    } catch {
      /* sem armazenamento: segue sem rascunho */
    }
  }, [etapa]);

  // Ao abrir: devolve o rascunho desta aba, se houver.
  useEffect(() => {
    const f = form.current;
    if (!f) return;
    try {
      const raw = sessionStorage.getItem(RASCUNHO);
      if (raw) {
        const { etapa: salva, entries } = JSON.parse(raw) as { etapa: number; entries: [string, string][] };
        const by = new Map<string, string[]>();
        for (const [k, v] of entries) by.set(k, [...(by.get(k) ?? []), v]);
        for (const el of Array.from(f.elements) as HTMLInputElement[]) {
          if (!el.name || el.type === "hidden" || el.type === "submit") continue;
          const vals = by.get(el.name) ?? [];
          if (el.type === "checkbox" || el.type === "radio") el.checked = vals.includes(el.value);
          else if (vals.length) el.value = vals[0];
        }
        const preenchido = entries.some(([k, v]) => k !== "status" && k !== "is_demo" && v !== "");
        setTemRascunho(preenchido);
        // Volta para a etapa em que a pessoa estava (a 4, Conferir, só depois de passar pelas outras).
        if (preenchido && Number.isInteger(salva)) setEtapa(Math.min(Math.max(salva, 0), ETAPAS.length - 2));
      }
    } catch {
      /* rascunho ilegível: ignora */
    }
    setR(respostas(f));
  }, []);

  useEffect(() => {
    if (etapa > 0) titulo.current?.focus();
  }, [etapa]);

  // Guarda a etapa junto do rascunho a cada troca de etapa.
  useEffect(() => {
    if (temRascunho || etapa > 0) atualizar();
  }, [atualizar, etapa, temRascunho]);

  function etapaValida(i: number) {
    const f = form.current;
    if (!f) return true;
    const campos = Array.from(f.querySelectorAll<HTMLInputElement>(`[data-etapa="${i}"] input, [data-etapa="${i}"] select, [data-etapa="${i}"] textarea`));
    for (const c of campos) {
      if (!c.checkValidity()) {
        c.reportValidity();
        return false;
      }
    }
    return true;
  }

  function ir(i: number) {
    if (i > etapa && !etapaValida(etapa)) return;
    setEtapa(i);
    window.scrollTo({ top: 0 });
  }

  function descartar() {
    try {
      sessionStorage.removeItem(RASCUNHO);
    } catch {
      /* nada */
    }
    form.current?.reset();
    setTemRascunho(false);
    setEtapa(0);
    if (form.current) setR(respostas(form.current));
  }

  const integra = r.integration_answer_analyst === "sim";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Etapa {etapa + 1} de {ETAPAS.length}. O que você preencher fica salvo como rascunho nesta aba até cadastrar.
        </p>
        {temRascunho && (
          <button type="button" onClick={descartar} className="text-sm font-medium text-primary-text underline underline-offset-2">
            Descartar rascunho
          </button>
        )}
      </div>

      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Etapas do cadastro">
        {ETAPAS.map((t, i) => (
          <li key={t}>
            <button
              type="button"
              onClick={() => ir(i)}
              aria-current={i === etapa ? "step" : undefined}
              className={cn(
                "w-full border-t-4 pt-2 text-left text-sm",
                i <= etapa ? "border-primary font-medium" : "border-border text-muted-foreground",
              )}
            >
              {i + 1}. {t}
              <span className="sr-only">{i < etapa ? ", feita" : i === etapa ? ", agora" : ", depois"}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div ref={caixa} className="min-w-0">
        <ActionForm
          action={action}
          onInput={() => atualizar()}
          onChange={() => atualizar()}
          onSubmit={(e) => {
            if (etapa !== ETAPAS.length - 1) {
              e.preventDefault();
              ir(etapa + 1);
              return;
            }
            try {
              sessionStorage.removeItem(RASCUNHO);
            } catch {
              /* nada */
            }
          }}
        >
          <Card className="space-y-5 p-5">
            <h2 ref={titulo} tabIndex={-1} className="text-lg font-semibold outline-none">
              {ETAPAS[etapa]}
            </h2>

            {/* Etapa 1: quem é. Todas as etapas ficam no mesmo formulário; as escondidas também vão no envio. */}
            <div data-etapa="0" hidden={etapa !== 0} className="grid gap-4 sm:grid-cols-2">
              <Campo id="name" label="Nome (fictício)" required maxLength={200} autoComplete="off" />
              <Campo id="synthetic_tax_id" label="CNPJ fictício" placeholder="00.000.000/0001-00" pattern="[0-9]{2}\.[0-9]{3}\.[0-9]{3}/[0-9]{4}-[0-9]{2}" />
              <Campo id="service_category" label="Categoria do serviço" required maxLength={100} />
              <div className="space-y-2">
                <Label htmlFor="solution_type">Tipo de solução</Label>
                <Select id="solution_type" name="solution_type" defaultValue="">
                  <option value="">Selecione</option>
                  {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="area_id">Área contratante</Label>
                <Select id="area_id" name="area_id" defaultValue="">
                  <option value="">Sem área</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="business_owner_id">
                  Dono de negócio{!gestor && <span className="text-destructive"> *</span>}
                </Label>
                <Select id="business_owner_id" name="business_owner_id" defaultValue="" required={!gestor} aria-describedby="dono-dica">
                  <option value="">{gestor ? `${gestor}, gestor da área` : "Escolha"}</option>
                  {donos.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </Select>
                <p id="dono-dica" className="text-xs text-muted-foreground">Responde pelos riscos do fornecedor. Todo fornecedor precisa de um.</p>
              </div>
              <Campo id="contact_email" label="E-mail de contato" type="email" placeholder="contato@example.com" />
              <div className="space-y-2">
                <Label htmlFor="status">Status no ciclo de vida</Label>
                <Select id="status" name="status" defaultValue="planejado" aria-describedby="status-dica">
                  {Object.entries(STATUS).map(([k, l]) => (
                    <option key={k} value={k}>{l}</option>
                  ))}
                </Select>
                <p id="status-dica" className="text-xs text-muted-foreground">&quot;Em contratação&quot; e &quot;Ativo&quot; exigem decisão vigente, não vetada e dentro da validade.</p>
              </div>
              {showDemo && (
                <label className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input type="checkbox" name="is_demo" defaultChecked className="size-4" />
                  Fornecedor de demonstração (só aceita e-mail @example.com)
                </label>
              )}
            </div>

            {/* Etapa 2: dados e acesso (tiering). */}
            <div data-etapa="1" hidden={etapa !== 1} className="space-y-5">
              {PERGUNTAS_ACESSO.map((p) => (
                <Radios key={p.name} {...p} />
              ))}
              <div hidden={!integra} className="space-y-3 rounded-lg border p-4">
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Como vai se integrar? O pior cenário define o acesso.</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(INTEGRATION_SCENARIOS).map(([k, l]) => (
                      <label key={k} className="flex items-start gap-2 text-sm">
                        <input type="checkbox" name="integration_scenarios" value={k} className="mt-0.5 size-4" />
                        {l}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="integration_essential" className="mt-0.5 size-4" />
                  A integração é essencial para o processo
                </label>
              </div>
            </div>

            {/* Etapa 3: continuidade (criticidade e regulação). */}
            <div data-etapa="2" hidden={etapa !== 2} className="space-y-5">
              <Radios {...PERGUNTA_CRIT} />
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">O que vale para ele? Marque o que se aplica.</legend>
                <p className="text-xs text-muted-foreground">
                  O sistema sugere &quot;crítico&quot; com processo essencial e mais um item, ou com exigência regulatória. A confirmação é feita
                  por uma pessoa, com justificativa, na página do fornecedor.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(CRITICALITY).map(([k, l]) => (
                    <label key={k} className="flex items-start gap-2 text-sm">
                      <input type="checkbox" name={k} className="mt-0.5 size-4" />
                      {l}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">O que ele toca? Cada marcação puxa as normas do setor no questionário.</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(REG_FLAGS).map(([k, l]) => (
                    <label key={k} className="flex items-start gap-2 text-sm">
                      <input type="checkbox" name="reg_flags" value={k} className="mt-0.5 size-4" />
                      {l}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            {/* Etapa 4: conferir antes de gravar (GOV.UK "check answers"). */}
            <div data-etapa="3" hidden={etapa !== 3}>
              <Conferir form={form.current} r={r} etapa={etapa} irPara={ir} />
            </div>

            <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
              {etapa > 0 ? (
                <Button type="button" variant="outline" onClick={() => ir(etapa - 1)}>
                  Voltar
                </Button>
              ) : (
                <Link href="/painel/fornecedores" className="self-center text-sm font-medium text-primary-text underline underline-offset-2">
                  Cancelar
                </Link>
              )}
              <Button type="submit">{etapa === ETAPAS.length - 1 ? "Cadastrar fornecedor" : "Continuar"}</Button>
            </div>
          </Card>
        </ActionForm>
        </div>

        <aside className="space-y-4" aria-label="Classificação e avisos">
          <Card className="p-5" aria-live="polite">
            <p className="text-xs text-muted-foreground">Classificação até agora</p>
            {previa.tier ? (
              <>
                <p className="mt-1 text-3xl font-semibold">Tier {previa.tier}</p>
                <p className="mt-1 text-sm">{previa.motivo}</p>
                {previa.provisorio && <p className="mt-1 text-sm text-muted-foreground">Provisório até a resposta sobre integração.</p>}
                {previa.faltam.length > 0 && <p className="mt-1 text-sm text-muted-foreground">Falta responder {juntar(previa.faltam)} para o tier ser gravado.</p>}
                <div className="mt-3 border-t pt-3">
                  <p className="text-sm font-medium">O que o Tier {previa.tier} exige</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                    {TIER_EXIGE[previa.tier].map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <>
                <p className="mt-1 text-xl font-semibold">Sem tier ainda</p>
                <p className="mt-1 text-sm text-muted-foreground">Falta responder {juntar(previa.faltam)}.</p>
              </>
            )}
            <p className="mt-3 text-xs text-muted-foreground">Prévia. O tier que vale é o que o sistema calcula ao cadastrar.</p>
          </Card>
          {cnpjs.length > 0 && (
            <Card className="p-5">
              <p className="text-sm font-semibold">CNPJ já cadastrado</p>
              <p className="mt-1 text-sm">
                {cnpjs.map((e) => `"${e.name}"`).join(", ")} {cnpjs.length > 1 ? "usam" : "usa"} este CNPJ. Confira se não é o mesmo fornecedor.
              </p>
              <ul className="mt-2 space-y-1">
                {cnpjs.map((e) => (
                  <li key={e.id}>
                    <Link href={`/painel/fornecedores/${e.id}`} className="text-sm font-medium text-primary-text underline underline-offset-2">
                      Abrir o cadastro de {e.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {iguais.length > 0 && (
            <Card className="p-5">
              <p className="text-sm font-semibold">Já existe um parecido</p>
              <p className="mt-1 text-sm">
                Você digitou &quot;{r.name.trim()}&quot;. {iguais.map((e) => `"${e.name}"`).join(", ")} já {iguais.length > 1 ? "estão cadastrados" : "está cadastrado"}.
              </p>
              <ul className="mt-2 space-y-1">
                {iguais.map((e) => (
                  <li key={e.id}>
                    <Link href={`/painel/fornecedores/${e.id}`} className="text-sm font-medium text-primary-text underline underline-offset-2">
                      Abrir o cadastro de {e.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function juntar(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`;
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

function Radios({ name, legenda, opcoes, dica }: Radio) {
  return (
    <fieldset className="space-y-2" aria-describedby={dica ? `${name}-dica` : undefined}>
      <legend className="text-sm font-medium">{legenda}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {opcoes.map(([v, l]) => (
          <label
            key={v}
            className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
          >
            <input type="radio" name={name} value={v} className="size-4 accent-primary" />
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
}

const ROTULO: Record<string, Record<string, string>> = {
  t_data_type: Object.fromEntries(PERGUNTAS_ACESSO[0].opcoes),
  t_access_level: Object.fromEntries(PERGUNTAS_ACESSO[1].opcoes),
  t_volume: Object.fromEntries(PERGUNTAS_ACESSO[2].opcoes),
  integration_answer_analyst: Object.fromEntries(PERGUNTAS_ACESSO[3].opcoes),
  t_business_crit: Object.fromEntries(PERGUNTA_CRIT.opcoes),
};

function Conferir({ form, etapa, irPara }: { form: HTMLFormElement | null; r: RespostasTier; etapa: number; irPara: (i: number) => void }) {
  if (!form || etapa !== 3) return null;
  const fd = new FormData(form);
  const s = (k: string) => (fd.get(k) as string | null) || "";
  const sel = (id: string) => {
    const el = form.querySelector<HTMLSelectElement>(`#${id}`);
    return el && el.value ? (el.selectedOptions[0]?.textContent ?? "") : "";
  };
  const marcados = (nomes: Record<string, string>, campo?: string) =>
    campo ? (fd.getAll(campo) as string[]).map((k) => nomes[k]).filter(Boolean) : Object.entries(nomes).filter(([k]) => fd.get(k) === "on").map(([, l]) => l);
  const linhas: { t: string; v: string; e: number }[] = [
    { t: "Nome", v: s("name"), e: 0 },
    { t: "CNPJ fictício", v: s("synthetic_tax_id"), e: 0 },
    { t: "Categoria do serviço", v: s("service_category"), e: 0 },
    { t: "Tipo de solução", v: sel("solution_type"), e: 0 },
    { t: "Área contratante", v: sel("area_id"), e: 0 },
    { t: "Dono de negócio", v: sel("business_owner_id") || (form.querySelector<HTMLSelectElement>("#business_owner_id")?.options[0]?.textContent ?? ""), e: 0 },
    { t: "E-mail de contato", v: s("contact_email"), e: 0 },
    { t: "Status", v: sel("status"), e: 0 },
    { t: "Dado pessoal", v: ROTULO.t_data_type[s("t_data_type")] ?? "", e: 1 },
    { t: "Acesso", v: ROTULO.t_access_level[s("t_access_level")] ?? "", e: 1 },
    { t: "Pessoas afetadas", v: ROTULO.t_volume[s("t_volume")] ?? "", e: 1 },
    { t: "Integração", v: ROTULO.integration_answer_analyst[s("integration_answer_analyst")] ?? "", e: 1 },
    ...(s("integration_answer_analyst") === "sim"
      ? [
          { t: "Como vai se integrar", v: marcados(INTEGRATION_SCENARIOS, "integration_scenarios").join("; "), e: 1 },
          { t: "Integração essencial", v: fd.get("integration_essential") === "on" ? "Sim" : "Não", e: 1 },
        ]
      : []),
    { t: "Dependência do negócio", v: ROTULO.t_business_crit[s("t_business_crit")] ?? "", e: 2 },
    { t: "O que vale para ele", v: marcados(CRITICALITY).join("; "), e: 2 },
    { t: "O que ele toca", v: marcados(REG_FLAGS, "reg_flags").join("; "), e: 2 },
  ];
  return (
    <dl className="divide-y text-sm">
      {linhas.map((l) => (
        <div key={l.t} className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr_auto] sm:items-baseline">
          <dt className="text-muted-foreground">{l.t}</dt>
          <dd className="break-words font-medium">{l.v || <span className="font-normal text-muted-foreground">Não respondido</span>}</dd>
          <dd>
            <button type="button" onClick={() => irPara(l.e)} className="text-sm font-medium text-primary-text underline underline-offset-2">
              Alterar<span className="sr-only"> {l.t.toLowerCase()}</span>
            </button>
          </dd>
        </div>
      ))}
    </dl>
  );
}
