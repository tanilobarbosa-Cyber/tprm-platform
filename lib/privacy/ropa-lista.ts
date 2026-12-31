/**
 * Lista de Operações (ROPA), UX-17g (página 21 do desenho). Sem regra nova: a revisão anual
 * é a do indicador PRIV-07 (operação viva sem revisão em 12 meses; sem revisão conta como
 * vencida) e "falta a triagem" é a do PRIV-02 (operação viva sem triagem de RIPD
 * concluída depois da última mudança importante, 105). A operação planejada também pede a triagem, antes de
 * começar, mas só entra no indicador quando o uso começa.
 * Datas em AAAA-MM-DD, no dia de São Paulo (quem chama passa `hoje` de lib/datas).
 */

export const ABAS_ROPA = [
  { id: "todas", label: "Todas" },
  { id: "revisar", label: "Para revisar" },
  { id: "sensivel", label: "Com dado sensível" },
] as const;
export type AbaRopa = (typeof ABAS_ROPA)[number]["id"];

export type OperacaoLista = {
  status: string; // planejada, ativa, em_revisao, encerrada
  reviewed_at: string | null;
  has_sensitive: boolean;
  has_children: boolean;
  triagem: SituacaoTriagem | null; // null = papel que não lê triagem
  /** 105: "não sei" sobre sair do Brasil, ou transferência sem país da lista ou sem mecanismo. */
  transferenciaPendente?: boolean;
};

export type SituacaoTriagem = "concluida" | "rascunho" | "nenhuma" | "mudou";

/** 105: triagem concluída antes da última mudança importante não vale mais (item 22; mesma conta do PRIV-02). */
export function situacaoTriagem(
  mudouEm: string | null | undefined,
  triagens: { status: string; concluded_at: string | null }[],
): SituacaoTriagem {
  const feitas = triagens.filter((t) => t.status === "concluida");
  if (feitas.some((t) => !mudouEm || (t.concluded_at !== null && Date.parse(t.concluded_at) >= Date.parse(mudouEm)))) return "concluida";
  if (triagens.some((t) => t.status === "rascunho")) return "rascunho";
  return feitas.length ? "mudou" : "nenhuma";
}

/** 105 (R18): "não sei" vira pendência, e registro antigo só com texto também. */
export function transferenciaPendente(o: {
  international_transfer: boolean | null | undefined;
  transfer_country_codes: string[] | null;
  transfer_mechanism: string | null;
}): boolean {
  if (o.international_transfer === false) return false;
  if (!o.international_transfer) return true;
  return !o.transfer_country_codes?.length || !o.transfer_mechanism || o.transfer_mechanism === "nao_sei";
}

const viva = (o: { status: string }) => o.status === "ativa" || o.status === "em_revisao";

/** Próxima revisão: 12 meses depois da última (PRIV-07). Sem revisão, não há data. */
export function proximaRevisao(reviewed_at: string | null): string | null {
  if (!reviewed_at) return null;
  const [a, m, d] = reviewed_at.slice(0, 10).split("-").map(Number);
  const alvo = new Date(Date.UTC(a + 1, m - 1, d));
  // 29/02 + 1 ano cai em 01/03 no Date; o fim de fevereiro é o mais próximo do "mesmo dia".
  if (alvo.getUTCMonth() !== m - 1) alvo.setUTCDate(0);
  return alvo.toISOString().slice(0, 10);
}

/** Vencida = viva e sem revisão, ou revisão de 12 meses atrás ou mais (mesma conta do PRIV-07). */
export function revisaoVencida(o: Pick<OperacaoLista, "status" | "reviewed_at">, hoje: string): boolean {
  if (!viva(o)) return false;
  const p = proximaRevisao(o.reviewed_at);
  return p === null || p <= hoje;
}

export function diasDesde(data: string, hoje: string): number {
  return Math.round((Date.parse(hoje) - Date.parse(data.slice(0, 10))) / 86_400_000);
}

export function faltaTriagem(o: Pick<OperacaoLista, "status" | "triagem">): boolean {
  return o.status !== "encerrada" && o.triagem !== null && o.triagem !== "concluida";
}

const faltaTransferencia = (o: Pick<OperacaoLista, "status" | "transferenciaPendente">) => o.status !== "encerrada" && !!o.transferenciaPendente;

export function naAba(aba: AbaRopa, o: OperacaoLista, hoje: string): boolean {
  if (aba === "revisar") return revisaoVencida(o, hoje) || faltaTransferencia(o);
  if (aba === "sensivel") return o.has_sensitive || o.has_children;
  return true;
}

/** Texto da coluna Revisão, em destaque quando pede ação. */
export function textoRevisao(o: OperacaoLista, hoje: string, fmt: (iso: string) => string): { texto: string; alerta: boolean } {
  if (o.status === "encerrada") return { texto: "Encerrada", alerta: false };
  if (faltaTriagem(o))
    return {
      texto: o.triagem === "rascunho" ? "Triagem em rascunho" : o.triagem === "mudou" ? "Mudou, pede nova triagem" : "Falta a triagem de RIPD",
      alerta: true,
    };
  if (faltaTransferencia(o)) return { texto: "Falta definir a transferência", alerta: true };
  if (o.status === "planejada") return { texto: "Começa depois", alerta: false };
  const p = proximaRevisao(o.reviewed_at);
  if (p === null) return { texto: "Nunca revisada", alerta: true };
  if (p <= hoje) {
    const n = diasDesde(p, hoje);
    return { texto: n === 0 ? "Vence hoje" : `Venceu há ${n} ${n === 1 ? "dia" : "dias"}`, alerta: true };
  }
  return { texto: fmt(p), alerta: false };
}

/** Botão da linha: a triagem vem antes da revisão; quem não pode agir só abre. */
export function acaoDaLinha(
  o: OperacaoLista,
  hoje: string,
  pode: { editar: boolean; triagem: boolean },
): { rotulo: string; ancora: string } {
  if (pode.triagem && faltaTriagem(o)) return { rotulo: o.triagem === "rascunho" ? "Continuar triagem" : "Fazer triagem", ancora: "?triagem=1#ripd" };
  if (pode.editar && faltaTransferencia(o)) return { rotulo: "Definir", ancora: "?editar=1#transferencia" };
  if (pode.editar && revisaoVencida(o, hoje)) return { rotulo: "Revisar", ancora: "?editar=1#editar" };
  return { rotulo: "Abrir", ancora: "" };
}

/**
 * Próximo passo da ficha da operação (página 22). A ordem segue a da lista: triagem que falta
 * (ou que ficou velha depois de uma mudança), transferência sem resposta, revisão vencida, risco aberto e, para legítimo interesse ou consentimento, o registro que o PRIV-01 cobra.
 * Só sugere o que o papel pode fazer; o resto vira texto sem botão.
 */
export function proximoPassoRopa(
  o: OperacaoLista & {
    legal_basis: string;
    lia_ref: string | null;
    consent_evidence: string | null;
    mudanca?: string | null;
    risco?: { id: string; nivel: string; nota: number } | null;
  },
  hoje: string,
  pode: { editar: boolean; triagem: boolean },
  fmt: (iso: string) => string,
): { titulo: string; texto: string; acao?: { rotulo: string; href: string } } | null {
  if (o.status === "encerrada") return null;
  if (faltaTriagem(o)) {
    const rascunho = o.triagem === "rascunho";
    if (o.triagem === "mudou")
      return {
        titulo: "Fazer nova triagem de RIPD",
        texto: `A operação mudou depois da última triagem${o.mudanca ? ` (${o.mudanca})` : ""}. O resultado antigo pode não valer mais.`,
        acao: pode.triagem ? { rotulo: "Fazer nova triagem", href: "?triagem=1#ripd" } : undefined,
      };
    return {
      titulo: rascunho ? "Concluir a triagem de RIPD" : "Fazer a triagem de RIPD",
      texto: rascunho
        ? "Há uma triagem em rascunho. Ela diz se a operação é de alto risco e se o relatório de impacto é necessário."
        : "A triagem diz se a operação é de alto risco (Resolução CD/ANPD nº 2/2022) e se o relatório de impacto é necessário.",
      acao: pode.triagem ? { rotulo: rascunho ? "Continuar triagem" : "Fazer triagem", href: "?triagem=1#ripd" } : undefined,
    };
  }
  if (faltaTransferencia(o)) {
    return {
      titulo: "Definir a transferência internacional",
      texto: "Falta dizer se os dados saem do Brasil, para qual país ou com qual mecanismo legal (LGPD art. 33).",
      acao: pode.editar ? { rotulo: "Definir agora", href: "?editar=1#transferencia" } : undefined,
    };
  }
  if (revisaoVencida(o, hoje)) {
    const p = proximaRevisao(o.reviewed_at);
    const n = p ? diasDesde(p, hoje) : 0;
    return {
      titulo: "Revisar esta operação",
      texto: p
        ? `A revisão anual venceu ${n === 0 ? "hoje" : `há ${n} ${n === 1 ? "dia" : "dias"}`}. Confira se algo mudou.`
        : "Esta operação nunca foi revisada. Confira se os dados ainda estão certos.",
      acao: pode.editar ? { rotulo: "Revisar agora", href: "?editar=1#editar" } : undefined,
    };
  }
  if (o.legal_basis === "legitimo_interesse" && !o.lia_ref) {
    return {
      titulo: "Registrar o teste de balanceamento",
      texto: "Legítimo interesse pede o teste de balanceamento registrado (LGPD art. 10). Hoje ele conta no indicador PRIV-01.",
      acao: pode.editar ? { rotulo: "Registrar", href: "?editar=1#editar" } : undefined,
    };
  }
  if (o.legal_basis === "consentimento" && !o.consent_evidence) {
    return {
      titulo: "Registrar como o consentimento é coletado",
      texto: "Consentimento precisa de prova de coleta e de como revogar (LGPD art. 8º). Hoje ele conta no indicador PRIV-01.",
      acao: pode.editar ? { rotulo: "Registrar", href: "?editar=1#editar" } : undefined,
    };
  }
  // Item 22: "Em dia" não combina com risco aberto na mesma operação.
  if (o.risco) {
    return {
      titulo: `Tratar o risco ${o.risco.nivel.toLowerCase()} aberto`,
      texto: `A triagem abriu um risco de nota ${o.risco.nota}, que ainda não foi encerrado nem aceito.`,
      acao: { rotulo: "Ver o risco", href: `/painel/riscos/${o.risco.id}` },
    };
  }
  if (o.status === "planejada") {
    return {
      titulo: "Avisar quando o uso começar",
      texto: "A triagem está feita. Quando o tratamento começar, mude o status para Ativa.",
      acao: pode.editar ? { rotulo: "Mudar status", href: "?editar=1#editar" } : undefined,
    };
  }
  const p = proximaRevisao(o.reviewed_at);
  return { titulo: "Em dia", texto: p ? `Próxima revisão até ${fmt(p)}.` : "Nada pendente." };
}
