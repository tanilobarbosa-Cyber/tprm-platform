"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/field";
import { enviarQuestionarioEmLote, trocarDonoEmLote } from "@/app/painel/fornecedores/lote-actions";
import { LOTE_MAX } from "@/lib/vendors/visoes";

export const LOTE_FORM = "lote";

type Opcao = { id: string; nome: string };

/**
 * Barra de ações para vários fornecedores (UX-16b, página 13; padrão "batch action bar" do
 * IBM Carbon e do Elastic EUI). As caixas de marcar ficam na tabela, ligadas a este formulário
 * pelo atributo form="lote". A barra só aparece com algo marcado, diz quantos estão marcados
 * (região viva para leitor de tela) e cada ação abre o próprio painel com os campos dela.
 * O banco aplica as mesmas regras de um fornecedor só, item por item, com trilha.
 */
export function BarraDoLote({
  filtros,
  podeAgir,
  questionarios,
  pessoas,
  prazoMinimo,
}: {
  filtros: string;
  podeAgir: boolean;
  questionarios: Opcao[];
  pessoas: Opcao[];
  prazoMinimo: string;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [painel, setPainel] = useState<"" | "questionario" | "dono">("");

  useEffect(() => {
    const ler = () =>
      setIds(
        Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${LOTE_FORM}"][name="ids"]:checked`)).map((c) => c.value),
      );
    ler();
    document.addEventListener("change", ler);
    return () => document.removeEventListener("change", ler);
  }, []);

  function limpar() {
    for (const c of Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${LOTE_FORM}"], input[data-lote-todos]`))) c.checked = false;
    setIds([]);
    setPainel("");
  }

  const n = ids.length;
  const demais = n > LOTE_MAX;

  return (
    <form id={LOTE_FORM} className="space-y-3">
      <input type="hidden" name="filtros" value={filtros} />
      <p role="status" className="sr-only">
        {n ? `${n} ${n === 1 ? "fornecedor marcado" : "fornecedores marcados"}` : ""}
      </p>
      {n > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-primary/10 px-4 py-3">
          <span className="text-sm font-medium">
            {n} {n === 1 ? "selecionado" : "selecionados"}
          </span>
          {podeAgir && (
            <>
              <Button type="button" variant="outline" size="sm" aria-expanded={painel === "questionario"} onClick={() => setPainel(painel === "questionario" ? "" : "questionario")}>
                Enviar questionário
              </Button>
              <Button type="button" variant="outline" size="sm" aria-expanded={painel === "dono"} onClick={() => setPainel(painel === "dono" ? "" : "dono")}>
                Trocar dono
              </Button>
            </>
          )}
          {/* Envia o próprio formulário por GET (ids=...&ids=...): a resposta é um anexo e a página fica onde está. */}
          <Button type="submit" variant="outline" size="sm" formMethod="get" formAction="/painel/fornecedores/csv" formNoValidate>
            {/* Nome com o número: na homologação o "Exportar CSV" do topo (lista inteira) foi usado no lugar deste. */}
            {n === 1 ? "Exportar o marcado" : `Exportar os ${n} marcados`}
          </Button>
          <button type="button" onClick={limpar} className="text-sm font-medium text-primary underline underline-offset-4">
            Limpar seleção
          </button>
          {demais && (
            <p className="w-full text-sm text-destructive">Marque no máximo {LOTE_MAX} fornecedores para enviar questionário ou trocar o dono.</p>
          )}
        </div>
      )}

      {n > 0 && podeAgir && painel === "questionario" && (
        <fieldset className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <legend className="px-1 text-sm font-medium">Enviar o mesmo questionário aos {n} marcados</legend>
          <div>
            <label htmlFor="lote-q" className="text-sm font-medium">Questionário</label>
            <Select id="lote-q" name="questionnaire_id" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {questionarios.map((q) => (
                <option key={q.id} value={q.id}>{q.nome}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="lote-prazo" className="text-sm font-medium">Prazo de resposta</label>
            <Input id="lote-prazo" name="due_date" type="date" min={prazoMinimo} required />
          </div>
          <Button type="submit" formAction={enviarQuestionarioEmLote} disabled={demais}>Enviar aos {n}</Button>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            Vai para o contato ativo do portal de cada um. Quem não tem contato fica de fora e aparece na mensagem. O contato entra
            no portal com o código por e-mail e vê o questionário lá.
          </p>
        </fieldset>
      )}

      {n > 0 && podeAgir && painel === "dono" && (
        <fieldset className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[16rem_1fr_auto] sm:items-end">
          <legend className="px-1 text-sm font-medium">Trocar o dono de negócio dos {n} marcados</legend>
          <div>
            <label htmlFor="lote-dono" className="text-sm font-medium">Novo dono</label>
            <Select id="lote-dono" name="business_owner_id" required defaultValue="">
              <option value="" disabled>Escolha</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>{p.nome}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="lote-motivo" className="text-sm font-medium">Motivo (vai para a trilha de cada fornecedor)</label>
            <Textarea id="lote-motivo" name="reason" required minLength={10} maxLength={500} className="min-h-10" />
          </div>
          <Button type="submit" formAction={trocarDonoEmLote} disabled={demais}>Trocar dos {n}</Button>
        </fieldset>
      )}
    </form>
  );
}

/** Caixa "marcar todos desta lista" no cabeçalho da tabela. */
export function MarcarTodos() {
  return (
    <input
      type="checkbox"
      aria-label="Marcar todos os fornecedores da lista"
      data-lote-todos=""
      className="size-4"
      onChange={(e) => {
        for (const c of Array.from(document.querySelectorAll<HTMLInputElement>(`input[form="${LOTE_FORM}"][name="ids"]`))) {
          c.checked = e.currentTarget.checked;
        }
        // Avisa a barra (ela escuta "change" no documento).
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}
