"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { CHILDREN_HINT, DATA_CATEGORIES, DATA_SUBJECTS, LEGAL_BASES, LEGAL_BASIS_HINTS, type RopaFormState } from "@/lib/privacy/ropa";
import { TransferFields, paraTela } from "@/components/privacy/transfer-fields";
import { avisosNova, basesPermitidas, guardaSemFim } from "@/lib/privacy/ropa-nova";
import { cn } from "@/lib/utils";

const ETAPAS = ["O que é", "Dados e pessoas", "Base legal e prazo", "Terceiros"] as const;

/**
 * Rascunho da nova operação (página 23). Fica no sessionStorage desta aba: some ao fechar a aba
 * ou ao registrar, nunca vai ao servidor nem ao localStorage (mesma regra do cadastro de
 * fornecedor, UX-10). Só dados sintéticos.
 */
const RASCUNHO = "centerline:rascunho-nova-operacao";

const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

const EXEMPLOS = [
  "Folha de pagamento: colaboradores, identificação e financeiro, obrigação legal.",
  "Plano de saúde: colaboradores e dependentes, identificação e saúde.",
  "Campanhas de e-mail: clientes, contato, consentimento.",
  "Ferramenta de envio de e-mail: o fornecedor é operador e recebe nome e e-mail.",
];

export function RopaWizard({
  action,
  areas,
  vendors,
}: {
  action: (state: RopaFormState, fd: FormData) => Promise<RopaFormState>;
  areas: { id: string; name: string }[];
  vendors: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const [etapa, setEtapa] = useState(0);
  const [salvoAs, setSalvoAs] = useState<string | null>(null);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [basis, setBasis] = useState("");
  const [transfer, setTransfer] = useState(paraTela());
  const [status, setStatus] = useState("");
  // Controlada: o React limpa o select ao fim da ação, e a área sumia depois de uma recusa do banco.
  const [area, setArea] = useState("");

  const bases = basesPermitidas(Object.keys(LEGAL_BASES), categories);
  const avisos = avisosNova(subjects, categories);
  const hint = basis in LEGAL_BASIS_HINTS ? LEGAL_BASIS_HINTS[basis as keyof typeof LEGAL_BASES] : null;

  // Base que deixou de valer (ex.: marcou saúde depois de escolher legítimo interesse) sai da escolha.
  useEffect(() => {
    if (basis && !bases.includes(basis)) setBasis("");
  }, [basis, bases]);

  // O banco recusou: volta ao que foi digitado e à última etapa, onde está o aviso.
  useEffect(() => {
    const v = state.values;
    if (!v || !form.current) return;
    setSubjects(v.data_subjects);
    setCategories(v.data_categories);
    setBasis(v.legal_basis);
    setTransfer(paraTela(v));
    setStatus(v.status);
    setArea(v.area_id);
    setEtapa(ETAPAS.length - 1);
  }, [state.values]);

  function salvar() {
    const f = form.current;
    if (!f) return;
    const entries: [string, string][] = [];
    for (const [k, v] of new FormData(f).entries()) if (typeof v === "string") entries.push([k, v]);
    try {
      sessionStorage.setItem(RASCUNHO, JSON.stringify({ etapa, entries }));
      setSalvoAs(hora(new Date()));
    } catch {
      /* sem armazenamento: segue sem rascunho */
    }
  }

  // Ao abrir: devolve o rascunho desta aba, se houver.
  useEffect(() => {
    const f = form.current;
    if (!f) return;
    try {
      const raw = sessionStorage.getItem(RASCUNHO);
      if (!raw) return;
      const { etapa: salva, entries } = JSON.parse(raw) as { etapa: number; entries: [string, string][] };
      const by = new Map<string, string[]>();
      for (const [k, v] of entries) by.set(k, [...(by.get(k) ?? []), v]);
      for (const el of Array.from(f.elements) as HTMLInputElement[]) {
        if (!el.name || el.type === "submit") continue;
        const vals = by.get(el.name) ?? [];
        if (el.type === "radio" || el.type === "hidden") continue; // vêm do estado, abaixo
        if (el.type === "checkbox") el.checked = vals.includes(el.value);
        else if (vals.length && el.tagName !== "SELECT") el.value = vals[0];
      }
      setSubjects(by.get("data_subjects") ?? []);
      setCategories(by.get("data_categories") ?? []);
      setBasis(by.get("legal_basis")?.[0] ?? "");
      const um = (k: string) => by.get(k)?.[0] ?? "";
      const escolhido = um("transfer_country_pick");
      setTransfer({
        resposta: um("international_transfer") as ReturnType<typeof paraTela>["resposta"],
        paises: [...new Set([...(by.get("transfer_country_codes") ?? []), ...(escolhido ? [escolhido] : [])])],
        mecanismo: um("transfer_mechanism"),
        detalhe: um("transfer_countries"),
      });
      setStatus(um("status"));
      setArea(by.get("area_id")?.[0] ?? "");
      if (Number.isInteger(salva)) setEtapa(Math.min(Math.max(salva, 0), ETAPAS.length - 1));
      setSalvoAs("antes");
    } catch {
      /* rascunho ilegível: ignora */
    }
  }, []);

  useEffect(() => {
    if (etapa > 0) titulo.current?.focus();
  }, [etapa]);

  function etapaValida(i: number) {
    const f = form.current;
    if (!f) return true;
    const campos = Array.from(f.querySelectorAll<HTMLInputElement>(`[data-etapa="${i}"] :is(input, select, textarea)`));
    for (const c of campos) {
      if (!c.checkValidity()) {
        c.reportValidity();
        return false;
      }
    }
    // "Pelo menos um" nos grupos de caixas: o navegador não sabe validar grupo.
    if (i === 1 && subjects.length === 0) return avisarGrupo("data_subjects", "Marque pelo menos um titular.");
    if (i === 1 && categories.length === 0) return avisarGrupo("data_categories", "Marque pelo menos uma categoria de dado.");
    const guarda = f.elements.namedItem("retention") as HTMLInputElement | null;
    if (i === 2 && guarda && guardaSemFim(guarda.value)) return avisarGrupo("retention", "Diga quando a guarda termina: um prazo ou um fato.");
    return true;
  }

  function avisarGrupo(name: string, msg: string) {
    const el = form.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (el) {
      el.setCustomValidity(msg);
      el.reportValidity();
      setTimeout(() => el.setCustomValidity(""), 0);
    }
    return false;
  }

  function ir(i: number) {
    for (let k = etapa; k < i; k++) if (!etapaValida(k)) return;
    salvar();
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
    setSubjects([]);
    setCategories([]);
    setBasis("");
    setTransfer(paraTela());
    setStatus("");
    setArea("");
    setSalvoAs(null);
    setEtapa(0);
  }

  const toggle = (list: string[], k: string, on: boolean) => (on ? [...list, k] : list.filter((x) => x !== k));
  const v = state.values;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Etapa {etapa + 1} de {ETAPAS.length}.{" "}
          {salvoAs === "antes"
            ? "Voltamos ao rascunho desta aba."
            : salvoAs
              ? `O rascunho foi salvo às ${salvoAs}.`
              : "O que você preencher fica salvo como rascunho nesta aba."}
        </p>
        {salvoAs && (
          <button type="button" onClick={descartar} className="text-sm font-medium text-primary-text underline underline-offset-2">
            Descartar rascunho
          </button>
        )}
      </div>

      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Etapas da nova operação">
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

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] [&>*]:min-w-0">
        <form
          ref={form}
          action={formAction}
          onChange={() => salvar()}
          // Validação por etapa (etapaValida): a do navegador pararia num campo escondido de outra etapa.
          noValidate
          onSubmit={(e) => {
            if (etapa !== ETAPAS.length - 1) {
              e.preventDefault();
              ir(etapa + 1);
              return;
            }
            for (let k = 0; k < ETAPAS.length; k++) {
              if (!etapaValida(k)) {
                e.preventDefault();
                setEtapa(k);
                setTimeout(() => etapaValida(k), 50);
                return;
              }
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

            {state.error && (
              <Alert variant="destructive" role="alert">
                <CircleAlert aria-hidden="true" />
                <span>Não salvo: {state.error.slice(0, 300)}</span>
              </Alert>
            )}

            {/* Todas as etapas ficam no mesmo formulário; as escondidas também vão no envio. */}
            <div data-etapa="0" hidden={etapa !== 0} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="name">Nome da operação</Label>
                <Input
                  id="name"
                  name="name"
                  required
                  minLength={3}
                  maxLength={200}
                  defaultValue={v?.name}
                  placeholder="Ex.: Folha de pagamento"
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="purpose">Para que o dado é usado</Label>
                <Textarea
                  id="purpose"
                  name="purpose"
                  required
                  minLength={10}
                  maxLength={2000}
                  defaultValue={v?.purpose}
                  placeholder="De forma específica. Ex.: pagar salários e recolher encargos (CLT e eSocial)."
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="area_id">Área responsável</Label>
                <Select id="area_id" name="area_id" required value={area} onChange={(e) => setArea(e.target.value)}>
                  <option value="" disabled>
                    Escolha
                  </option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </div>
              {/* 105 (item 43): sem esta pergunta não dá para saber se o uso já começou. */}
              <fieldset className="space-y-2 sm:col-span-2">
                <legend className="text-sm font-medium">O uso destes dados já começou?</legend>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  {[
                    ["ativa", "Sim, já está em uso"],
                    ["planejada", "Ainda não, está planejado"],
                  ].map(([k, label]) => (
                    <label key={k} className="flex min-h-6 items-center gap-2 text-sm">
                      <input type="radio" name="status" value={k} required checked={status === k} onChange={() => setStatus(k)} className="size-4" />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <div data-etapa="1" hidden={etapa !== 1} className="space-y-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">De quem são os dados?</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.entries(DATA_SUBJECTS).map(([k, label]) => (
                    <label key={k} className="flex min-h-6 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="data_subjects"
                        value={k}
                        checked={subjects.includes(k)}
                        onChange={(e) => setSubjects(toggle(subjects, k, e.target.checked))}
                        className="size-4"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {subjects.includes("criancas") && <p className="text-xs text-muted-foreground">{CHILDREN_HINT}</p>}
              </fieldset>
              {/* A linha fica num invólucro: borda no próprio fieldset faz o legend cortar a linha, e legend flutuante quebra a grade no Edge (teste de tela da UX-17g3). */}
              <div className="border-t pt-4">
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Que dados são usados?</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {Object.entries(DATA_CATEGORIES).map(([k, label]) => (
                      <label key={k} className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="data_categories"
                          value={k}
                          checked={categories.includes(k)}
                          onChange={(e) => setCategories(toggle(categories, k, e.target.checked))}
                          className="mt-0.5 size-4 shrink-0"
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
            </div>

            <div data-etapa="2" hidden={etapa !== 2} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="legal_basis">Base legal</Label>
                <Select
                  id="legal_basis"
                  name="legal_basis"
                  required
                  value={basis}
                  onChange={(e) => setBasis(e.target.value)}
                  aria-describedby="legal_basis_hint"
                >
                  <option value="" disabled>
                    Escolha
                  </option>
                  {bases.map((k) => (
                    <option key={k} value={k}>
                      {LEGAL_BASES[k as keyof typeof LEGAL_BASES]}
                    </option>
                  ))}
                </Select>
                <p id="legal_basis_hint" className="text-xs text-muted-foreground">
                  {hint ?? "A lista mostra só as bases que valem para os dados marcados na etapa 2."}
                </p>
              </div>
              {basis === "legitimo_interesse" && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="lia_ref">Teste de balanceamento (referência)</Label>
                  <Input
                    id="lia_ref"
                    name="lia_ref"
                    maxLength={200}
                    defaultValue={v?.lia_ref ?? ""}
                    aria-describedby="lia_ref_hint"
                    placeholder="Ex.: LIA-2026-007 v1, aprovado pelo Encarregado em 10/12/2026"
                  />
                  <p id="lia_ref_hint" className="text-xs text-muted-foreground">
                    Onde está o teste que pesa o interesse da empresa contra os direitos do titular (LGPD art. 10). Só a referência, sem
                    dado de pessoa.
                  </p>
                </div>
              )}
              {basis === "consentimento" && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="consent_evidence">Coleta e revogação do consentimento</Label>
                  <Textarea
                    id="consent_evidence"
                    name="consent_evidence"
                    maxLength={500}
                    defaultValue={v?.consent_evidence ?? ""}
                    aria-describedby="consent_evidence_hint"
                    placeholder="Ex.: caixa de aceite no cadastro, com data e versão do termo; revogação em Conta > Privacidade."
                  />
                  <p id="consent_evidence_hint" className="text-xs text-muted-foreground">
                    Como a empresa prova o aceite e como o titular revoga com a mesma facilidade (LGPD art. 8º).
                  </p>
                </div>
              )}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="retention">Por quanto tempo o dado fica guardado</Label>
                <Input
                  id="retention"
                  name="retention"
                  required
                  minLength={3}
                  maxLength={500}
                  defaultValue={v?.retention}
                  placeholder="Ex.: 5 anos após o fim do contrato"
                />
              </div>
            </div>

            <div data-etapa="3" hidden={etapa !== 3} className="space-y-5">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Que fornecedores recebem ou tratam estes dados?</legend>
                <p className="text-xs text-muted-foreground">
                  Opcional. Aparecem só os fornecedores com o papel no tratamento classificado (controlador, operador). Dá para ligar ou
                  retirar depois, na ficha da operação.
                </p>
                {vendors.length ? (
                  <div className="grid max-h-60 gap-2 overflow-y-auto sm:grid-cols-2">
                    {vendors.map((f) => (
                      <label key={f.id} className="flex min-h-6 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="vendor_ids"
                          value={f.id}
                          defaultChecked={v?.vendor_ids?.includes(f.id)}
                          className="size-4"
                        />
                        {f.name}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Nenhum fornecedor cadastrado.</p>
                )}
              </fieldset>
              <div className="border-t pt-4">
                <TransferFields
                  valor={transfer}
                  onChange={(t) => {
                    setTransfer(t);
                    // País adicionado ou tirado muda campos escondidos, que não disparam o onChange do formulário.
                    setTimeout(salvar, 0);
                  }}
                />
              </div>
              <div className="space-y-1.5 border-t pt-4">
                <Label htmlFor="security_measures">Medidas de segurança (resumo)</Label>
                <Textarea
                  id="security_measures"
                  name="security_measures"
                  required
                  minLength={10}
                  maxLength={2000}
                  defaultValue={v?.security_measures ?? ""}
                  placeholder="Ex.: acesso por perfil com MFA, criptografia em repouso, trilha de auditoria."
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              {etapa > 0 ? (
                <Button type="button" variant="outline" onClick={() => setEtapa(etapa - 1)}>
                  Voltar
                </Button>
              ) : (
                <Link href="/painel/privacidade/ropa" className={buttonVariants({ variant: "outline" })}>
                  Cancelar
                </Link>
              )}
              <Button type="submit" disabled={pending}>
                {etapa < ETAPAS.length - 1 ? "Continuar" : pending ? "Registrando..." : "Registrar operação"}
              </Button>
            </div>
          </Card>
        </form>

        <Card className="space-y-4 p-5" aria-labelledby="o-que-muda">
          <h2 id="o-que-muda" className="text-lg font-semibold">
            O que isso muda
          </h2>
          {avisos.length ? (
            <dl className="space-y-3">
              {avisos.map((a) => (
                <div key={a.titulo}>
                  <dt className="text-sm font-medium">{a.titulo}</dt>
                  <dd className="text-xs text-muted-foreground">{a.texto}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              Marcar dado sensível ou de criança muda as bases aceitas e pode pedir a triagem de RIPD.
            </p>
          )}
          <div className="border-t pt-4">
            <h3 className="text-sm font-medium">Exemplo</h3>
            <p className="mt-1 text-sm">{EXEMPLOS[etapa]}</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
