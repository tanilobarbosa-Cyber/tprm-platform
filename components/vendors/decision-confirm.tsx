"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { dia } from "@/lib/datas";
import { viraExcecao } from "@/lib/vendors/conclusao";
import { CAUSA_TEXTO } from "@/lib/vendors/decision-sheet";
import { ehExcecao, motivos, motivosTexto, validadePrevista, type Validade } from "@/lib/vendors/quadro-decisao";

type Opcao = { id: string; label: string; rank: number; exigePlano: boolean };

/**
 * Confirmar antes de decidir (UX-7b; página 9 do desenho). Igual ao ConfirmSubmit, mas a janela
 * repete o que vai ser gravado: o veredito escolhido, a nota, o calculado, a validade e a
 * justificativa digitada. O botão diz a ação ("Registrar Condicional B"), nunca "OK".
 *
 * A validade mostrada é a mesma conta do banco (decision_activate, 101): a data que chega primeiro
 * entre a reavaliação, o último prazo do plano e o primeiro aceite a vencer. Veredito mais brando que o calculado, ou risco acima do limite, vira exceção: a
 * validade é a que o aprovador escolher. Tier 1 e crítico esperam assinatura (099, regra R2).
 * A tela só avisa; a regra continua no decide_vendor.
 */
export function DecisionConfirm({
  fornecedor,
  nota,
  calculadoId,
  calculadoLabel,
  opcoes,
  limites,
  hoje,
  quemAprova,
  riscosAcima,
  tier,
  critico,
  soVetado,
}: {
  fornecedor: string;
  nota: number | null;
  calculadoId: string;
  calculadoLabel: string;
  opcoes: Opcao[];
  /** Datas que limitam a decisão (decision_context); null quando o quadro não carregou. */
  limites: Validade | null;
  hoje: string;
  quemAprova: string;
  /** Riscos abertos do fornecedor acima do limite aceito. */
  riscosAcima: number;
  tier: number | null;
  critico: boolean;
  /** Motivo quando só cabe "vetado" (controle eliminatório, inconclusivo, tier desatualizado). */
  soVetado?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [escolha, setEscolha] = useState<{ op: Opcao | undefined; texto: string }>({ op: undefined, texto: "" });

  const maxRank = Math.max(...opcoes.map((o) => o.rank));
  const calc = opcoes.find((o) => o.id === calculadoId);
  const porque = motivos({ veredito: escolha.op?.id ?? "vetado", maisBrando: viraExcecao(escolha.op?.rank, calc?.rank, maxRank), riscosAcima, tier, critico });
  const excecao = ehExcecao(porque);
  const prev = limites && escolha.op ? validadePrevista(limites, { exigePlano: escolha.op.exigePlano, vetado: escolha.op.id === "vetado" }, hoje) : null;
  const ate = prev ? `${dia(prev.ate)}, ${CAUSA_TEXTO[prev.causa]}` : "Calculada ao registrar";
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
            ? `Vira exceção porque ${motivosTexto(porque)}. Fica pendente até a aprovação ${quemAprova} e fica na trilha. Depois de registrada, não pode ser editada.`
            : porque.length > 0
            ? `Pede assinatura porque ${motivosTexto(porque)}. Só entra em vigor com a assinatura ${quemAprova} e fica na trilha. Depois de registrada, não pode ser editada.`
            : `A decisão entra em vigor agora e fica na trilha. Depois de registrada, ela não pode ser editada.${escolha.op?.id === "vetado" ? " O veto abre uma tarefa para o dono de negócio restringir o uso ou sair." : ""}`}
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
            <dd className="font-semibold tabular-nums">{barrado ? "–" : excecao ? `Quem aprovar define${prev && prev.causa !== "ciclo" ? `, no máximo ${ate}` : " (até 12 meses)"}` : porque.length > 0 && prev?.causa === "ciclo" ? "Até a reavaliação, contada da assinatura" : ate}</dd>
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
