"use client";

import { useState, type ReactNode } from "react";
import { RipdCriteriaFields } from "@/components/privacy/ripd-criteria";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { Select, Textarea } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { altoRisco, explicacao, type Criterios } from "@/lib/privacy/ripd-lista";

type ServerAction = (fd: FormData) => Promise<void>;
type Valores = Criterios & { justification: string };
const CHAVES = [
  "g_large_scale",
  "g_significant_effect",
  "s_new_technology",
  "s_public_monitoring",
  "s_automated_decision",
  "s_sensitive_or_vulnerable",
] as const;
const ESCALA = [1, 2, 3, 4, 5];

/** Conclusão pelo Encarregado: `visto` é a versão que a página mostrou (104). */
export type Conclusao = { action: ServerAction; visto: string; temGestor: boolean; hoje: string };

/**
 * Triagem em rascunho (página 24/25 do desenho): critérios à esquerda e o resultado ao lado,
 * recalculado a cada marcação com a mesma conta da coluna gerada da 037. O resultado gravado é
 * sempre o do banco.
 * 104 (item 21): a conclusão leva os critérios que estão na tela, salvos ou não, então o que fica
 * registrado é o que a pessoa viu. Antes, valia o último rascunho salvo.
 */
export function RipdEditor({
  action,
  values,
  podeEditar,
  leitura,
  conclusao,
  riscoAberto = false,
  pedeResposta = false,
}: {
  action: ServerAction;
  values: Valores;
  podeEditar: boolean;
  /** Critérios só para ler, para quem não edita o rascunho. */
  leitura?: ReactNode;
  conclusao?: Conclusao;
  /** A operação já tem risco aberto por outra triagem: a conclusão usa o mesmo. */
  riscoAberto?: boolean;
  /** O Encarregado devolveu com perguntas: mostra o campo da resposta. */
  pedeResposta?: boolean;
}) {
  const [c, setC] = useState<Valores>(values);
  const r = explicacao(c, riscoAberto);
  const abreRisco = altoRisco(c) && !riscoAberto;
  const mudou = CHAVES.some((k) => c[k] !== values[k]) || c.justification !== values.justification;
  const ler = (f: HTMLFormElement) =>
    setC({
      ...(Object.fromEntries(CHAVES.map((k) => [k, (f.elements.namedItem(k) as HTMLInputElement | null)?.checked ?? false])) as Criterios),
      justification: (f.elements.namedItem("justification") as HTMLTextAreaElement | null)?.value ?? "",
    });

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
        {podeEditar ? (
          <ActionForm action={action} onChange={(e) => ler(e.currentTarget)}>
            <Card className="space-y-4 p-5">
              <RipdCriteriaFields values={values} />
              {pedeResposta && (
                <div className="space-y-1.5 border-t pt-4">
                  <Label htmlFor="return_answer">Resposta ao Encarregado</Label>
                  <Textarea id="return_answer" name="return_answer" required minLength={10} maxLength={1000} aria-describedby="resposta-ajuda" />
                  <p id="resposta-ajuda" className="text-xs text-muted-foreground">Depois de enviada, a resposta não muda. Ajuste os critérios acima se for o caso.</p>
                </div>
              )}
              <div className="flex justify-end border-t pt-4">
                <Button type="submit" variant={pedeResposta ? "default" : "outline"}>
                  {pedeResposta ? "Salvar e responder" : "Salvar rascunho"}
                </Button>
              </div>
            </Card>
          </ActionForm>
        ) : (
          leitura
        )}
        <Card className="space-y-4 p-5" aria-labelledby="resultado">
          <div aria-live="polite">
            <p className="text-xs text-muted-foreground">Resultado{podeEditar ? " do que está na tela" : ""}</p>
            <h2 id="resultado" className="text-2xl font-semibold">
              {r.titulo}
            </h2>
            <p className="mt-2 text-sm">{r.texto}</p>
          </div>
          <div className="border-t pt-4">
            <h3 className="text-sm font-medium">O que acontece agora</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {r.passos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
          </div>
        </Card>
      </div>

      {conclusao && (
        <Card className="p-5">
          <h2 className="mb-1 font-semibold">Concluir com parecer do Encarregado</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            Fica registrado o que está marcado na tela{mudou ? ", com as mudanças que você ainda não salvou" : ""}: <strong>{r.titulo}</strong>.
            Depois de concluída, a triagem não muda (abre-se outra).
          </p>
          <ActionForm action={conclusao.action} id="concluir" className="space-y-4">
            {/* Sempre os mesmos campos: o ActionForm só devolve o que foi digitado se os nomes baterem. */}
            {CHAVES.map((k) => (
              <input key={k} type="hidden" name={k} value={c[k] ? "on" : ""} />
            ))}
            <input type="hidden" name="justification" value={c.justification} />
            <input type="hidden" name="seen" value={conclusao.visto} />
            <div className="space-y-1.5">
              <Label htmlFor="opinion">Parecer</Label>
              <Textarea
                id="opinion"
                name="opinion"
                required
                minLength={20}
                maxLength={3000}
                placeholder="Ex.: alto risco por dado de saúde de toda a base; elaborar RIPD antes de renovar o contrato."
              />
            </div>
            <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <legend className="px-1 text-sm font-medium">Condição (opcional)</legend>
              <div className="space-y-2">
                <Label htmlFor="condition">O que precisa ser feito</Label>
                <Input id="condition" name="condition" minLength={10} maxLength={180} aria-describedby="condition-ajuda" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="condition_due">Até quando</Label>
                <Input id="condition_due" name="condition_due" type="date" min={conclusao.hoje} />
              </div>
              <p id="condition-ajuda" className="text-xs text-muted-foreground sm:col-span-2">
                Aparece na triagem e para quem decide o aceite do risco. Com alto risco, vira ação do dono do risco, com este prazo.
              </p>
            </fieldset>
            <fieldset disabled={!abreRisco} hidden={!abreRisco}>
              <legend className="mb-2 text-sm font-medium">Risco que será aberto</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="likelihood">Probabilidade do risco (1 a 5)</Label>
                  <Select id="likelihood" name="likelihood" required defaultValue="3">
                    {ESCALA.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="impact">Impacto do risco (1 a 5)</Label>
                  <Select id="impact" name="impact" required defaultValue="4">
                    {ESCALA.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </Select>
                </div>
                {!conclusao.temGestor && (
                  <p className="text-sm font-medium sm:col-span-2">
                    A área desta operação não tem gestor. Peça ao administrador para definir em Áreas e pessoas: ele será o dono do risco.
                  </p>
                )}
              </div>
            </fieldset>
            <ConfirmSubmit
              label="Concluir triagem"
              title={`Concluir como "${r.titulo}"?`}
              consequence={`${r.passos[1]} Depois de concluída, a triagem não muda.`}
              confirmLabel="Concluir triagem"
            />
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
