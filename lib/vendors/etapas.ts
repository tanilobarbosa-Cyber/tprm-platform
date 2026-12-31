/**
 * Ficha do fornecedor (UX-7, item 16; página 6 do desenho): as cinco etapas e o próximo passo.
 *
 * Regra pura, sem banco, para o teste (tests/ficha-etapas.test.mjs) ler direto no Node.
 * Quem decide o que cada papel pode fazer é o banco; aqui só se escolhe o texto e se o botão
 * de ação aparece (o mesmo espelho de papel das telas: docs/rbac.md).
 */

export type Estado = "feito" | "agora" | "depois";
export type Etapa = { id: "cadastro" | "questionario" | "revisao" | "decisao" | "acompanhamento"; label: string; estado: Estado };

export type EntradaFicha = {
  vendorId: string;
  /** Avaliação mais recente (sem as canceladas), ou null. */
  ultima: { id: string; status: string; due_date: string; submitted_at: string | null } | null;
  /** A avaliação concluída mais recente já tem decisão (pendente ou vigente). */
  decididaUltima: boolean;
  /** Decisão vigente: veredito e validade. */
  vigente: { verdict: string; valid_until: string | null } | null;
  /** Decisão ou exceção esperando a assinatura do CISO ou do comitê (099). */
  excecaoPendente: boolean;
  /** Sem tier calculado: falta o analista classificar (102, item 89). */
  semTier?: boolean;
  achadosAbertos: number;
  proximaReavaliacao: string | null;
  hoje: string;
  /** admin e analista: enviam e revisam questionário. */
  staff: boolean;
  /** Só o analista registra a decisão (decide_vendor). */
  decide: boolean;
};

export type ProximoPasso = { titulo: string; texto: string; acao?: { label: string; href: string } };

const LABEL: Record<Etapa["id"], string> = {
  cadastro: "Cadastro",
  questionario: "Questionário",
  revisao: "Revisão",
  decisao: "Decisão",
  acompanhamento: "Acompanhamento",
};

const ORDEM: Etapa["id"][] = ["cadastro", "questionario", "revisao", "decisao", "acompanhamento"];

/** Qual etapa é "agora"; as anteriores ficam feitas e as seguintes, depois. */
export function etapaAtual(e: EntradaFicha): Etapa["id"] {
  const s = e.ultima?.status;
  if (s === "enviado" || s === "em_andamento" || s === "rascunho") return "questionario";
  if (s === "respondido" || s === "em_revisao") return "revisao";
  if (s === "concluido") return e.decididaUltima && !e.excecaoPendente && (decisaoValida(e) || vetoValido(e)) ? "acompanhamento" : "decisao";
  // Sem avaliação: decisão antiga ainda válida segue em acompanhamento; senão, começa pelo questionário.
  if (decisaoValida(e)) return "acompanhamento";
  return e.semTier ? "cadastro" : "questionario";
}

export function decisaoValida(e: Pick<EntradaFicha, "vigente" | "hoje">): boolean {
  return !!e.vigente && e.vigente.verdict !== "vetado" && !!e.vigente.valid_until && e.vigente.valid_until >= e.hoje;
}

/** Veto dentro da validade: a decisão existe, então a ficha não pede outra. */
export function vetoValido(e: Pick<EntradaFicha, "vigente" | "hoje">): boolean {
  return e.vigente?.verdict === "vetado" && !!e.vigente.valid_until && e.vigente.valid_until >= e.hoje;
}

export function etapas(e: EntradaFicha): Etapa[] {
  const atual = ORDEM.indexOf(etapaAtual(e));
  return ORDEM.map((id, i) => ({ id, label: LABEL[id], estado: i < atual ? "feito" : i === atual ? "agora" : "depois" }));
}

/** "dd/mm/aaaa" de uma data do calendário, sem fuso (mesma leitura de lib/datas.ts). */
function br(d: string): string {
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
}

const VEREDITO: Record<string, string> = {
  aprovado: "Aprovado",
  condicional_b: "Condicional B",
  condicional_a: "Condicional A",
  vetado: "Vetado",
};

export function proximoPasso(e: EntradaFicha): ProximoPasso {
  const u = e.ultima;
  const avaliacao = u ? `/painel/avaliacoes/${u.id}` : "";
  const enviar = { label: "Enviar questionário", href: `/painel/questionarios/montar?fornecedor=${e.vendorId}` };
  const perfil = `/painel/fornecedores/${e.vendorId}/perfil-risco`;

  if (!u || u.status === "cancelado") {
    if (decisaoValida(e)) return acompanhar(e);
    if (e.semTier)
      return {
        titulo: "Classificar o fornecedor",
        texto: "Faltam respostas sobre dados, acesso ou dependência. Elas definem o tier e o questionário certo.",
        acao: e.staff ? { label: "Classificar agora", href: `/painel/fornecedores/${e.vendorId}/editar` } : undefined,
      };
    return {
      titulo: e.vigente ? "Reavaliar o fornecedor" : "Enviar o questionário",
      texto: e.vigente ? "A decisão venceu ou foi vetada. Um questionário novo abre o próximo ciclo." : "O fornecedor ainda não recebeu questionário.",
      acao: e.staff ? enviar : undefined,
    };
  }
  switch (u.status) {
    case "rascunho":
      return { titulo: "Enviar o questionário", texto: "O questionário está em rascunho e o fornecedor ainda não o recebeu.", acao: { label: e.staff ? "Abrir e enviar" : "Ver avaliação", href: avaliacao } };
    case "enviado":
    case "em_andamento": {
      const venceu = u.due_date < e.hoje;
      return {
        titulo: "Aguardar o fornecedor",
        texto: venceu ? `O prazo de resposta venceu em ${br(u.due_date)}.` : `O fornecedor responde até ${br(u.due_date)}.`,
        acao: { label: "Ver avaliação", href: avaliacao },
      };
    }
    case "respondido":
      return {
        titulo: "Revisar as respostas",
        texto: u.submitted_at ? `O fornecedor enviou as respostas em ${br(u.submitted_at.slice(0, 10))}.` : "O fornecedor enviou as respostas.",
        acao: { label: e.staff ? "Revisar agora" : "Ver avaliação", href: avaliacao },
      };
    case "em_revisao":
      return { titulo: "Concluir a revisão", texto: "A revisão das respostas está em andamento.", acao: { label: e.staff ? "Continuar a revisão" : "Ver avaliação", href: avaliacao } };
    case "concluido":
      if (e.excecaoPendente)
        return { titulo: "Aguardar a assinatura da decisão", texto: "A decisão registrada espera a assinatura do CISO ou do comitê.", acao: { label: "Ver decisão", href: perfil } };
      if (e.decididaUltima && vetoValido(e))
        return {
          titulo: "Fornecedor vetado",
          texto: `O veto vale até ${br(e.vigente!.valid_until!)}. Só uma avaliação nova pode mudar a decisão.`,
          acao: { label: "Ver decisão", href: perfil },
        };
      if (!e.decididaUltima || !decisaoValida(e))
        return {
          titulo: "Registrar a decisão",
          texto: e.decididaUltima ? "A decisão deste ciclo venceu." : "A revisão terminou. O perfil de risco mostra a nota e o veredito calculado.",
          acao: { label: e.decide ? "Decidir agora" : "Ver perfil de risco", href: perfil },
        };
      return acompanhar(e);
    default:
      return acompanhar(e);
  }
}

function acompanhar(e: EntradaFicha): ProximoPasso {
  const v = e.vigente;
  const partes = [v ? `Decisão ${VEREDITO[v.verdict] ?? v.verdict}${v.valid_until ? ` vale até ${br(v.valid_until)}` : ""}.` : ""];
  if (e.proximaReavaliacao) partes.push(`Próxima reavaliação em ${br(e.proximaReavaliacao)}.`);
  if (e.achadosAbertos > 0)
    return {
      titulo: "Acompanhar os achados",
      texto: [...partes, `${e.achadosAbertos === 1 ? "Há 1 achado aberto" : `Há ${e.achadosAbertos} achados abertos`}.`].filter(Boolean).join(" "),
      acao: { label: "Ver achados", href: `/painel/fornecedores/${e.vendorId}?aba=achados` },
    };
  return {
    titulo: "Acompanhar o fornecedor",
    texto: partes.filter(Boolean).join(" ") || "Nada pendente agora.",
    acao: { label: "Ver perfil de risco", href: `/painel/fornecedores/${e.vendorId}/perfil-risco` },
  };
}

/** Rótulo curto do próximo passo para a lista de fornecedores (UX-17a, página 13: Decidir, Reavaliar, Ver ficha). */
const CURTO: Record<string, string> = {
  "Classificar o fornecedor": "Classificar",
  "Enviar o questionário": "Enviar questionário",
  "Reavaliar o fornecedor": "Reavaliar",
  "Aguardar o fornecedor": "Ver avaliação",
  "Revisar as respostas": "Revisar",
  "Concluir a revisão": "Revisar",
  "Aguardar a assinatura da decisão": "Ver decisão",
  "Fornecedor vetado": "Ver decisão",
  "Registrar a decisão": "Decidir",
  "Acompanhar os achados": "Ver achados",
};

/**
 * O mesmo próximo passo da ficha, em uma palavra ou duas, para a coluna "Próximo passo" da lista.
 * Em acompanhamento com reavaliação em até 60 dias (ou vencida), o passo vira "Reavaliar".
 * Sem ação para o papel (ex.: Enviar questionário de quem não é da equipe), vira "Ver ficha".
 */
export function passoCurto(e: EntradaFicha): { label: string; href: string } {
  const p = proximoPasso(e);
  const ficha = { label: "Ver ficha", href: `/painel/fornecedores/${e.vendorId}` };
  const acompanhando = p.titulo === "Acompanhar o fornecedor" || p.titulo === "Acompanhar os achados";
  if (acompanhando && e.staff && e.proximaReavaliacao && e.proximaReavaliacao <= somaDias(e.hoje, 60)) {
    return { label: "Reavaliar", href: `/painel/questionarios/montar?fornecedor=${e.vendorId}` };
  }
  const label = CURTO[p.titulo];
  if (!label || !p.acao) return ficha;
  // Quem não tem a ação vê o rótulo da ficha ("Ver avaliação", "Ver perfil de risco").
  if (p.acao.label.startsWith("Ver ") && !label.startsWith("Ver ")) return { label: p.acao.label.replace("Ver perfil de risco", "Ver perfil"), href: p.acao.href };
  return { label, href: p.acao.href };
}

function somaDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
