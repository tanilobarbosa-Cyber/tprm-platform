/**
 * Triagem de RIPD (migração 037). Critérios da Resolução CD/ANPD nº 2/2022, art. 4º, em texto
 * próprio: alto risco = pelo menos um critério geral E pelo menos um específico. O resultado é
 * calculado pelo banco; aqui só rótulos e quem vê o quê (menu e botões; a RLS decide).
 */

export const RIPD_GENERAL = {
  g_large_scale: {
    label: "Larga escala",
    hint: "Muitos titulares, grande volume de dados, tratamento frequente ou duradouro, ou grande alcance geográfico.",
  },
  g_significant_effect: {
    label: "Pode afetar significativamente direitos dos titulares",
    hint: "Pode impedir o exercício de um direito ou o uso de um serviço, ou causar dano material ou moral (discriminação, fraude, violação à imagem ou à reputação).",
  },
} as const;

export const RIPD_SPECIFIC = {
  s_new_technology: {
    label: "Tecnologia emergente ou inovadora",
    hint: "Ex.: reconhecimento facial, IA que analisa pessoas, dispositivos conectados que coletam dado pessoal.",
  },
  s_public_monitoring: {
    label: "Vigilância ou controle de área acessível ao público",
    hint: "Ex.: câmeras em loja, recepção ou estacionamento; rastreamento de pessoas em espaço aberto.",
  },
  s_automated_decision: {
    label: "Decisão só por tratamento automatizado, inclusive perfil",
    hint: "Ex.: aprovação de crédito, seleção de candidatos ou definição de preço sem revisão humana.",
  },
  s_sensitive_or_vulnerable: {
    label: "Dado sensível, ou de criança, adolescente ou idoso",
    hint: "Marcado pelo banco quando o ROPA já indica dado sensível ou de criança e adolescente.",
  },
} as const;

export type RipdCriterion = keyof typeof RIPD_GENERAL | keyof typeof RIPD_SPECIFIC;
export const RIPD_CRITERIA = [...Object.keys(RIPD_GENERAL), ...Object.keys(RIPD_SPECIFIC)] as RipdCriterion[];

export const RIPD_RESULT = {
  alto_risco: { label: "Alto risco: RIPD recomendado", variant: "warning" as const },
  sem_alto_risco: { label: "Sem alto risco", variant: "success" as const },
};

export const RIPD_STATUS = { rascunho: "Rascunho", concluida: "Concluída" } as const;

/** Mirrors the RLS of migration 037 (docs/rbac.md, seção 4). Risk owner reads and fills only own area. */
export const RIPD_READERS = ["admin", "analyst", "dpo", "ciso", "committee", "risk_owner", "visitante", "auditor"] as const;
export const RIPD_FILLERS = ["analyst", "dpo", "risk_owner"] as const;
export const canSeeRipd = (role: string | null) => !!role && (RIPD_READERS as readonly string[]).includes(role);
export const canFillRipd = (role: string | null) => !!role && (RIPD_FILLERS as readonly string[]).includes(role);
export const canConcludeRipd = (role: string | null) => role === "dpo";
