"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { viraExcecao } from "@/lib/vendors/conclusao";

type Opcao = { id: string; label: string; rank: number };

/**
 * Confirmar antes de decidir (UX-7b; página 9 do desenho). Igual ao ConfirmSubmit, mas a janela
 * repete o que vai ser gravado: o veredito escolhido, a nota, o calculado, a validade e a
 * justificativa digitada. O botão diz a ação ("Registrar Condicional B"), nunca "OK".
 *
 * A validade mostrada é a mesma conta do banco (decision_activate: Tier 1 12 meses, Tier 2 24,
 * Tier 3 36). Veredito mais brando que o calculado vira exceção: fica pendente e a validade é a
 * que o aprovador escolher. A tela só avisa; a regra continua no decide_vendor.
 */
export function DecisionConfirm({
  fornecedor,
  nota,
  calculadoId,
  calculadoLabel,
  opcoes,
  valeAte,
  quemAprova,
  soVetado,
}: {
  fornecedor: string;
  nota: number | null;
  calculadoId: string;
  calculadoLabel: string;
  opcoes: Opcao[];
  /** Validade de uma decisão sem exceção, já formatada (dd/mm/aaaa). */
  valeAte: string;
  quemAprova: string;
  /** Motivo quando só cabe "vetado" (controle eliminatório, inconclusivo, tier desatualizado). */
  soVetado?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [escolha, setEscolha] = useState<{ op: Opcao | undefined; texto: string }>({ op: undefined, texto: "" });

  const maxRank = Math.max(...opcoes.map((o) => o.rank));
  const calc = opcoes.find((o) => o.id === calculadoId);
  const excecao = viraExcecao(escolha.op?.rank, calc?.rank, maxRank);
  const curto = (l: string) => l.split(" (")[0];
  const nome = escolha.op ? curto(escolha.op.label) : "";
  // O banco recusa (decide_vendor); a janela avisa antes e não deixa enviar.
  const barrado = !!soVetado && !!escolha.op && escolha.op.id !== "vetado";

  function abrir(form: HTMLFormElement | null) {
    if (!form) return;
    // Campos obrigatórios primeiro (justificativa com 10 caracteres): o navegador mostra o erro no campo.
    if (!form.reportValidity()) return;
    const v = (form.elements.namedItem("verdict") as HTMLSelectElement | null)?.value;
    const t = (form.elements.namedItem("justification") as HTMLTextAreaElement | null)?.value ?? "";
    setEscolha({ op: opcoes.find((o) => o.id === v), texto: t.trim() });
    ref.current?.showModal();
  }

  return (
    <>
      <Button type="button" size="sm" onClick={(e) => abrir(e.currentTarget.form)}>
        Registrar decisão
      </Button>
      <dialog
        ref={ref}
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-consequencia`}
        className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-lg border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-black/50"
      >
        <h2 id={`${id}-titulo`} className="text-lg font-semibold">
          {barrado ? `Não dá para registrar “${nome}” para ${fornecedor}` : `Registrar “${nome}” para ${fornecedor}?`}
        </h2>
        <p id={`${id}-consequencia`} className="mt-2 text-sm">
          {barrado
            ? `Este veredito não pode ser registrado: ${soVetado}. Volte e escolha "Vetado", ou resolva o motivo antes.`
            : excecao
            ? `É mais brando que o calculado, então vira exceção: fica pendente até a aprovação ${quemAprova} e fica na trilha. Depois de registrada, não pode ser editada.`
            : "A decisão entra em vigor agora e fica na trilha. Depois de registrada, ela não pode ser editada."}
        </p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Nota</dt>
            <dd className="font-semibold tabular-nums">{nota == null ? "Sem nota" : `${nota} de 100`}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Calculado</dt>
            <dd className="font-semibold">{curto(calculadoLabel)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Vale até</dt>
            <dd className="font-semibold tabular-nums">{barrado ? "–" : excecao ? "Quem aprovar define (até 12 meses)" : valeAte}</dd>
          </div>
        </dl>
        <div className="mt-4 text-sm">
          <p className="text-muted-foreground">Sua justificativa</p>
          <p className="mt-1 whitespace-pre-wrap break-words font-medium">{escolha.texto}</p>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" autoFocus onClick={() => ref.current?.close()}>
            Voltar e revisar
          </Button>
          {!barrado && <Button type="submit">Registrar {nome}</Button>}
        </div>
      </dialog>
    </>
  );
}
