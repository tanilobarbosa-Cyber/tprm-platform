import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** Server-side guard for staff pages: session + MFA (aal2) + profile. RLS still decides what is visible. */
export async function requireStaff() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");
  if (claims.aal !== "aal2") redirect("/mfa");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, display_name")
    .eq("user_id", claims.sub)
    .maybeSingle();

  const role = (profile?.role as "admin" | "analyst" | "risk_owner" | "ciso" | "committee" | "dpo" | "visitante" | "auditor" | undefined) ?? null;
  // Invite-only demo and auditor (064): each read-only session is logged (append-only, 30 min window).
  if (role === "visitante" || role === "auditor") await supabase.rpc("log_access");

  return {
    supabase,
    userId: claims.sub as string,
    name: (profile?.display_name as string | undefined) ?? "usuário",
    role,
  };
}

/** Only messages written by our own database rules are shown to the user; anything else is generic. */
export function friendlyDbError(message: string | undefined): string {
  if (!message) return "Não foi possível salvar.";
  const ours = [
    "A simulação só existe para proposta",
    "Só administrador ou auditor, com MFA, exporta a trilha",
    // UX-17d (090): mudança de tier pede motivo.
    "Esta mudança altera o tier: escreva o motivo",
    // UX-17c (089): cobrar o fornecedor.
    "Somente analista ou admin com MFA pode cobrar",
    "Só dá para cobrar questionário",
    "Prazo vencido: prorrogue",
    "Este fornecedor já foi cobrado hoje",
    "Fornecedor sem contato ativo no portal",
    "Questionário não encontrado",
    "Número de linhas inválido",
    "trail_exports é só de inclusão",
    "Pergunta ",
    "Entre com MFA para mudar os avisos",
    "Entre com MFA para salvar a visão",
    "Entre com MFA para apagar a visão",
    "Conta só de leitura: a visão",
    "Dê um nome de até 40",
    "Você já tem uma visão",
    "Limite de 20 visões",
    "Filtro inválido para salvar",
    "Visão não encontrada",
    "Só administrador, com MFA, libera",
    "Você não libera o seu próprio app",
    "Motivo da liberação",
    "Pessoa não encontrada ou desativada",
    "Conta só de leitura: os avisos",
    "Pareceres em lote",
    "Para devolver ao fornecedor",
    "Motivo da devolução",
    "Justificativa obrigatória",
    "Papel no tratamento",
    "Somente analista, admin ou Encarregado",
    "Validação exige",
    "Escreva o parecer",
    "Segregação de funções",
    "Validade do aceite",
    "Aceite de risco já decidido",
    "Risco só fica",
    "Um aceite de risco",
    "Somente admin",
    "Dono do risco precisa",
    "Defina o dono do risco",
    "Só o",
    "Este aceite já foi decidido",
    "Este nível de aprovação",
    "Aceite de risco é decidido",
    "Dono de negócio precisa",
    "Gestor da área precisa",
    "A solicitação não pode",
    "Solicitação:", // 102
    // 103: aceite de risco
    "Informe quem participou",
    "Informe a referência da ata",
    "Falta o parecer do CISO",
    "Condição do aceite",
    "Escolha a posição",
    "Este aceite não espera",
    "Este aceite já tem o parecer",
    "O parecer do aceite",
    "Escolha o dono de negócio", // 102
    "Esta solicitação já foi",
    "Informe o motivo",
    "Use \"Iniciar avaliação\"",
    "Você não pode desativar",
    "Somente analista",
    "Escolha pelo menos um framework",
    "Nenhum controle se aplica",
    "Controle da biblioteca",
    "O questionário foi montado",
    "Prazo mínimo",
    "Prazo vencido",
    "Novo prazo",
    "Esta avaliação",
    "Passo de revisão",
    "Prazo do achado",
    "Informe como",
    "Este achado",
    "Achado",
    "Ação",
    "Contato",
    "Este e-mail é de um usuário interno",
    "Nenhuma ação aberta",
    "Prazo da ação",
    "Informe o prazo da ação", // 072: a guarda das ações passou a ser reescrita aqui
    "TRUNCATE bloqueado", // 072 (G-01): nunca chega pela API, mas fica legível se chegar
    "Envio de evidência", // 073 (G-05): recibo do servidor ausente ou que não confere
    "Chave do recibo", // 073: só pelo SQL Editor
    "Só analista",
    "Mudança de status",
    "Descreva a evidência",
    "Este risco",
    "Cadastre o domínio",
    "Aguarde 10 minutos",
    "O domínio analisado",
    "A origem do risco",
    // 096: travas de integridade
    "A marca de demonstração",
    "A evidência enviada",
    "O parecer da ação",
    "Evidência registrada",
    "O fornecedor do risco",
    "Risco sem fornecedor",
    "Escolha a pessoa", // 106
    "Risco não é apagado",
    "Categoria fora do escopo",
    "Informe os controles compensatórios",
    "Já existe proposta",
    "Esta proposta",
    "Apetite de risco",
    "Só respostas",
    "Parecer da evidência",
    "Plano de remediação",
    "Veredito inválido",
    "Só CISO ou comitê",
    "Só o comitê",
    "Validade da exceção",
    "O quadro mudou", // 099: risco acima do limite depois do pedido
    "Somente analista ou admin pode pedir", // 081: pedido de complemento por pergunta
    "Pedido de complemento",
    "Marque pelo menos",
    "Esta resposta está travada",
    "Falta complementar",
    "Não há pedido de complemento",
    "Esta decisão",
    "Faixas de",
    "Somente membros",
    "Somente leitura",
    "Acesso de visitante",
    "Este e-mail já tem conta",
    "Já existe convite",
    "Este e-mail é de contato",
    "Visitante não encontrado",
    // 030 and 031
    "Integração entre sistemas",
    "Motivo obrigatório",
    "Controle obrigatório",
    "Controle ",
    "Este controle",
    "Há controles obrigatórios",
    "Só controle obrigatório",
    "Não há questionário aberto",
    "Resposta inválida",
    // 036
    "ROPA:",
    "Somente analista ou Encarregado",
    // 037
    "RIPD:",
    // 046
    "Arquivo de evidência",
    // 042
    "Troca de gestor da área",
    // 041
    "Encerramento do fornecedor",
    "Fornecedor com risco aberto",
    "Para encerrar o risco",
    "Informe o motivo do encerramento",
    "Informe a evidência",
    "Somente analista ou admin encerra",
    // 051 a 054 (correção da lógica de decisão). O teste tests/db-messages.test.mjs
    // falha se uma migração nova levantar mensagem que não esteja nesta lista.
    "Peso e ativo",
    "Somente o analista decide",
    "Avaliação desatualizada",
    "Avaliação inconclusiva", // 056 (C1.4)
    "Revisão da regra", // 057 (C1.5)
    "Revisão de risco", // 058 (C2.1)
    "Ciclo de vida", // 059 (C2.2)
    "Informe o que mudou na revisão", // review_risk (009), refeita na 058
    "Informe probabilidade e impacto do risco alvo",
    "N/A recebe parecer",
    "Faltam ",
    "O fornecedor é Tier",
    "Questionário de Tier",
    // 061 (U2): mensagens do portal do fornecedor redefinidas na migração
    "Acesso do fornecedor",
    "Questionário indisponível",
    "Pergunta inexistente",
    "Responda primeiro a pergunta de entrada",
    "Com a pergunta de entrada",
    // 063 (U16) reescreve funções antigas: as mensagens delas passam a contar no teste de 050+
    "Assinatura de aceite",
    "Aprovação exige",
    "Indicadores:",
    "Link inválido",
    "Carta de aceite",
    "Liberação de cadastro",
    "Observação muito longa",
    "Só admin",
    "Acesso negado",
    "Marca de operação",
    // 065 (D1 2.2): versão do modelo e decisão imutável
    "Modelo do scorecard:",
    "Decisão registrada não muda",
    // 097 (R1 e R5): encerramento e nota do risco com segunda pessoa
    "Este risco tem pedido",
    "Este risco já tem pedido",
    "Risco encerrado não recebe",
    "Defina o dono do risco antes",
    "O dono deste risco é quem",
    "Encerramento de risco",
    "Assinatura de encerramento",
    "Segregação de funções",
    "O prazo do risco",
    "Descreva o controle existente",
    "Somente analista ou admin cria risco",
    "Informe probabilidade e impacto do risco",
    "A nota ficou abaixo",
    // 098 (R4 a R6): vida do achado
    "Achado encerrado não muda",
    "Reabrir achado",
    "Achado sem risco",
    "Prorrogação do achado",
    "Este achado já tem pedido",
    "Só achado aberto se liga",
    "Histórico do achado",
    "A nota deste risco está abaixo",
    // 100 (R3): tier e fornecedor crítico
    "Queda de tier",
    "Respostas que se contradizem",
    // 101 (R14): o que o dono fez com o fornecedor vetado
    "Tarefa do veto",
    // 107 (R15 e R17): proposta do dono, arquivo interno e entrega parcial
    "Proposta:",
    "Entrega parcial",
    "Descreva o que falta",
    "Ação com arquivo interno",
    // 108 (R8): envio da correção
    "Correção sem arquivo",
    "Este texto é igual",
    // 109 (R16): contestação e retirada de envio
    "Contestação",
    "Este envio já foi analisado",
  ];
  if (ours.some((p) => message.startsWith(p))) return message;
  // 082 (UX-14c): nota curta ou longa no pedido de complemento ("Pergunta 3: diga o que falta...").
  if (/^Pergunta \d{1,3}: diga o que falta/.test(message)) return message;
  if (message.includes("vendors_demo_email_reserved")) return "Fornecedor de demonstração só aceita e-mail @example.com.";
  if (message.includes("residual_le_inherent")) return "O risco residual não pode ser maior que o inerente.";
  if (message.includes("row-level security")) return "Você não tem permissão para esta ação.";
  if (message.includes("acceptance_approvals_acceptance_id_approver_id_key"))
    return "A mesma pessoa não pode assinar dois níveis do mesmo aceite.";
  if (message.includes("acceptance_approvals_acceptance_id_level_key")) return "Este nível já foi assinado.";
  if (message.includes("risk_acceptances_one_pending")) return "Já existe um pedido de aceite pendente para este risco.";
  if (message.includes("assessments_demo_email")) return "Fornecedor de demonstração só aceita contato @example.com.";
  if (message.includes("assessments_contact_email_check")) return "E-mail do contato inválido.";
  if (message.includes("business_areas_name_key")) return "Já existe uma área com esse nome.";
  if (message.includes("vendor_contacts_email_active")) return "Este e-mail já tem acesso ativo (talvez em outro fornecedor).";
  if (message.includes("vendor_risks_target_le_inherent")) return "O risco alvo não pode ser maior que o inerente.";
  if (message.includes("org_settings_sla_order")) return "O SLA deve crescer do crítico para o baixo.";
  if (message.includes("finding_risks_finding_id_risk_id_key")) return "Este achado já está ligado a esse risco.";
  if (message.includes("vendors_domain_check")) return "Domínio inválido. Use só o nome, por exemplo fornecedor.com.br.";
  if (message.includes("vendor_risks_tprm_has_vendor")) return "Risco de terceiro precisa de um fornecedor.";
  if (message.includes("vendor_risks_vendor_id_fkey")) return "Este fornecedor tem riscos registrados: encerre o fornecedor, não apague.";
  if (message.includes("check constraint")) return "Algum campo está fora do formato esperado.";
  return "Não foi possível salvar.";
}
