"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { TRANSFER_ANSWERS, TRANSFER_MECHANISMS, type TransferAnswer } from "@/lib/privacy/ropa";
import { ADEQUADOS, CONFERIR_ADEQUACAO, PAISES, nomePais } from "@/lib/privacy/paises";

export type Transferencia = { resposta: TransferAnswer | ""; paises: string[]; mecanismo: string; detalhe: string };

/** Do valor gravado (ou devolvido pelo banco) para a tela. Nulo é "não sei ainda"; indefinido, sem resposta. */
export function paraTela(v?: {
  international_transfer: boolean | null | undefined;
  transfer_country_codes: string[] | null;
  transfer_mechanism: string | null;
  transfer_countries: string | null;
}): Transferencia {
  const r = v?.international_transfer;
  return {
    resposta: !v || r === undefined ? "" : r === null ? "nao_sei" : r ? "sim" : "nao",
    paises: v?.transfer_country_codes ?? [],
    mecanismo: v?.transfer_mechanism ?? "",
    detalhe: v?.transfer_countries ?? "",
  };
}

/**
 * "Os dados saem do Brasil?" (105, R18), usado na nova operação e na edição. "Não sei ainda" fica gravado
 * como pendência, nunca como "não". Com "sim", pede país da lista e mecanismo do art. 33. O banco repete a regra.
 * O país escolhido e ainda não adicionado também vai no envio (transfer_country_pick).
 */
export function TransferFields({ valor, onChange }: { valor: Transferencia; onChange: (v: Transferencia) => void }) {
  const [escolha, setEscolha] = useState("");
  const lista = useRef<HTMLSelectElement>(null);
  const { resposta, paises, mecanismo, detalhe } = valor;
  const todos = escolha && !paises.includes(escolha) ? [...paises, escolha] : paises;
  const fora = todos.filter((c) => !ADEQUADOS.includes(c));

  function adicionar() {
    if (!escolha) return lista.current?.focus();
    onChange({ ...valor, paises: todos });
    setEscolha("");
  }

  return (
    <div id="transferencia" className="scroll-mt-6 space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Os dados saem do Brasil?</legend>
        <p className="text-xs text-muted-foreground">
          Conta também o acesso de fora e a ferramenta hospedada em outro país. &quot;Não sei ainda&quot; fica como pendência até alguém confirmar.
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {Object.entries(TRANSFER_ANSWERS).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="international_transfer"
                value={k}
                required
                checked={resposta === k}
                onChange={() => onChange({ ...valor, resposta: k as TransferAnswer })}
                className="size-4"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {resposta === "sim" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="transfer_country_pick">Para quais países</Label>
            {paises.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {paises.map((c) => (
                  <li key={c} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
                    <input type="hidden" name="transfer_country_codes" value={c} />
                    {nomePais(c)}
                    <button
                      type="button"
                      className="min-h-6 px-1 text-xs font-medium text-primary-text underline underline-offset-2"
                      aria-label={`Tirar ${nomePais(c)}`}
                      onClick={() => onChange({ ...valor, paises: paises.filter((x) => x !== c) })}
                    >
                      Tirar
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <Select
                ref={lista}
                id="transfer_country_pick"
                name="transfer_country_pick"
                required={paises.length === 0}
                value={escolha}
                onChange={(e) => setEscolha(e.target.value)}
              >
                <option value="">{paises.length ? "Escolha outro país" : "Escolha o país"}</option>
                {Object.entries(PAISES)
                  .filter(([c]) => !paises.includes(c))
                  .map(([c, nome]) => (
                    <option key={c} value={c}>
                      {nome}
                    </option>
                  ))}
              </Select>
              <Button type="button" variant="outline" className="h-10" onClick={adicionar}>
                Adicionar
              </Button>
            </div>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="transfer_mechanism">Mecanismo legal da transferência</Label>
            <Select
              id="transfer_mechanism"
              name="transfer_mechanism"
              required
              value={mecanismo}
              onChange={(e) => onChange({ ...valor, mecanismo: e.target.value })}
              aria-describedby="transfer_mechanism_hint"
            >
              <option value="" disabled>
                Escolha
              </option>
              {Object.entries(TRANSFER_MECHANISMS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
            <p id="transfer_mechanism_hint" className="text-xs text-muted-foreground" aria-live="polite">
              {mecanismo === "adequacao" && fora.length
                ? `A decisão de adequação cobre a União Europeia (Resolução CD/ANPD nº 32/2026). Para ${fora.map(nomePais).join(", ")}, escolha outro mecanismo.`
                : mecanismo === "adequacao" && todos.some((c) => CONFERIR_ADEQUACAO.includes(c))
                  ? "Islândia, Liechtenstein e Noruega não são da União Europeia. Confira se a Resolução CD/ANPD nº 32/2026 cobre o país."
                  : "A LGPD só permite enviar dado para fora com uma destas hipóteses (art. 33; Resolução CD/ANPD nº 19/2024)."}
            </p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="transfer_countries">Quem recebe lá fora (opcional)</Label>
            <Input
              id="transfer_countries"
              name="transfer_countries"
              maxLength={300}
              value={detalhe}
              onChange={(e) => onChange({ ...valor, detalhe: e.target.value })}
              placeholder="Ex.: ferramenta de envio de e-mail (fictícia)"
            />
          </div>
        </div>
      )}
    </div>
  );
}
