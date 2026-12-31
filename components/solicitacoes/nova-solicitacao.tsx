"use client";

import { useEffect, useRef, useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, Textarea } from "@/components/ui/field";
import { SOLUTION_TYPES } from "@/lib/vendors/labels";
import { ACESSO, DEPENDENCIA, sinaisDeDadoPessoal } from "@/lib/solicitacoes/lista";

/**
 * Nova solicitação (UX-17b, página 12 do desenho): perguntas curtas, "Não sei" vale como
 * resposta, e o rascunho fica salvo.
 *
 * Rascunho: sessionStorage desta aba (mesma regra do cadastro em etapas, UX-10). Salva sozinho
 * a cada mudança e no botão "Salvar rascunho"; some ao enviar ou ao fechar a aba. Nunca vai ao
 * servidor nem ao localStorage. Se o envio der erro, o ActionForm devolve o que foi digitado.
 */
const RASCUNHO = "centerline:rascunho-nova-solicitacao";

type Area = { id: string; name: string; manager_id: string | null };

export function NovaSolicitacao({
  action,
  nomeJaExiste,
  hoje,
  areas,
  minhaArea,
  souDono,
}: {
  action: (fd: FormData) => Promise<void>;
  nomeJaExiste: (nome: string) => Promise<boolean>;
  /** Hoje em São Paulo (aaaa-mm-dd): a data de início não fica no passado; o banco também recusa. */
  hoje: string;
  areas: Area[];
  minhaArea: string | null;
  souDono: boolean;
}) {
  // O ActionForm usa o próprio ref no <form>: o formulário é achado dentro desta caixa.
  const caixa = useRef<HTMLDivElement>(null);
  const pegarForm = () => caixa.current?.querySelector("form") ?? null;
  const [aviso, setAviso] = useState("");
  const [repetido, setRepetido] = useState("");
  const [sinais, setSinais] = useState<string[]>([]);

  /** "Não" para dados pessoais com texto que cita CPF, holerite etc.: avisa, sem travar (item 52). */
  function conferirDados() {
    const f = pegarForm();
    if (!f) return;
    const fd = new FormData(f);
    const s = (k: string) => String(fd.get(k) ?? "");
    setSinais(s("dados_pessoais") === "nao" ? sinaisDeDadoPessoal(s("service_description"), s("business_need")) : []);
  }

  async function conferirNome(nome: string) {
    const n = nome.trim();
    setRepetido(n.length >= 3 && (await nomeJaExiste(n).catch(() => false)) ? n : "");
  }

  function salvar(manual = false) {
    const f = pegarForm();
    if (!f) return;
    const entries: [string, string][] = [];
    for (const [k, v] of new FormData(f).entries()) if (typeof v === "string") entries.push([k, v]);
    try {
      sessionStorage.setItem(RASCUNHO, JSON.stringify(entries));
      if (manual) setAviso("Rascunho salvo nesta aba do navegador.");
    } catch {
      if (manual) setAviso("O navegador não deixou salvar o rascunho.");
    }
  }

  // Ao abrir: devolve o rascunho desta aba, se houver.
  useEffect(() => {
    const f = pegarForm();
    if (!f) return;
    try {
      const raw = sessionStorage.getItem(RASCUNHO);
      if (!raw) return;
      const by = new Map<string, string>(JSON.parse(raw) as [string, string][]);
      for (const el of Array.from(f.elements) as HTMLInputElement[]) {
        if (!el.name || el.type === "hidden" || el.type === "submit" || el.type === "button") continue;
        if (el.type === "radio") el.checked = by.get(el.name) === el.value;
        else if (by.has(el.name)) el.value = by.get(el.name) ?? "";
      }
      setAviso("Rascunho recuperado desta aba.");
      conferirDados();
    } catch {
      /* rascunho ilegível: começa vazio */
    }
  }, []);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div ref={caixa} className="min-w-0">
      <Card className="p-5">
        <ActionForm
          action={action}
          onInput={() => salvar()}
          onChange={() => {
            salvar();
            conferirDados();
          }}
          onSubmit={() => {
            try {
              sessionStorage.removeItem(RASCUNHO);
            } catch {
              /* nada */
            }
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="vendor_name">Nome do fornecedor</Label>
              <Input id="vendor_name" name="vendor_name" required minLength={2} maxLength={200} autoComplete="off" onBlur={(e) => conferirNome(e.target.value)} aria-describedby="nome-aviso" />
              <p id="nome-aviso" role="status" className="text-xs">
                {repetido && `Já existe fornecedor ou pedido com o nome "${repetido}". Confira com a equipe de risco antes de pedir de novo.`}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="area_id">Área que vai usar</Label>
              <Select id="area_id" name="area_id" required defaultValue={minhaArea ?? ""}>
                <option value="" disabled>Escolha</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                    {a.manager_id ? "" : ", sem gestor"}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="service_description">O que o fornecedor vai fazer</Label>
            <Textarea id="service_description" name="service_description" required minLength={10} maxLength={2000} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="business_need">Por que precisamos</Label>
            <Textarea id="business_need" name="business_need" required minLength={10} maxLength={2000} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="solution_type">Tipo de solução</Label>
              <Select id="solution_type" name="solution_type" defaultValue="">
                <option value="">Não sei</option>
                {Object.entries(SOLUTION_TYPES).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expected_start">Quando precisa começar</Label>
              <Input id="expected_start" name="expected_start" type="date" min={hoje} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="access_need">Que acesso ele vai ter?</Label>
              <Select id="access_need" name="access_need" defaultValue="">
                <option value="">Não sei</option>
                {Object.entries(ACESSO).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="business_crit">Quanto o negócio vai depender dele?</Label>
              <Select id="business_crit" name="business_crit" defaultValue="">
                <option value="">Não sei</option>
                {Object.entries(DEPENDENCIA).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="risk_help">Qual risco esta contratação ajuda a tratar? (opcional)</Label>
            <Input id="risk_help" name="risk_help" maxLength={500} aria-describedby="risco-dica" autoComplete="off" />
            <p id="risco-dica" className="text-xs text-muted-foreground">Exemplo: um cofre de senhas reduz o risco de senha guardada em planilha.</p>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">Vai tratar dados pessoais?</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                ["sim", "Sim"],
                ["nao", "Não"],
                ["nao_sei", "Não sei"],
              ].map(([v, l]) => (
                <label
                  key={v}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
                >
                  <input type="radio" name="dados_pessoais" value={v} required className="size-4 accent-primary" />
                  {l}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Na dúvida, marque Não sei: a equipe de risco confirma depois.</p>
            <p role="status" className="text-sm">
              {sinais.length > 0 && `Você marcou "Não", mas o texto cita ${sinais.join(", ")}. Confira a resposta. Na dúvida, marque Não sei.`}
            </p>
          </fieldset>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p role="status" className="mr-auto text-xs text-muted-foreground">{aviso}</p>
            <Button type="button" variant="outline" onClick={() => salvar(true)}>
              Salvar rascunho
            </Button>
            <Button type="submit">Enviar solicitação</Button>
          </div>
        </ActionForm>
      </Card>
      </div>

      <Card className="space-y-4 p-5">
        <h2 className="text-lg font-semibold">O que acontece depois</h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>O analista confere o pedido.</li>
          <li>O fornecedor responde a um questionário, se for preciso.</li>
          <li>Você recebe a decisão com as condições.</li>
        </ol>
        <div className="border-t pt-4 text-sm">
          <p className="text-xs text-muted-foreground">Dono de negócio</p>
          <p className="mt-0.5 font-semibold">{souDono ? "Você, até alguém trocar" : "O gestor da área escolhida"}</p>
          <p className="mt-1 text-xs text-muted-foreground">O dono responde pelos riscos do fornecedor.</p>
        </div>
      </Card>
    </div>
  );
}
