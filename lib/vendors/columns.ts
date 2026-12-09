/**
 * Colunas que a tela lê de `vendors` (migração 039). O papel `authenticated` tem SELECT coluna a
 * coluna, sem `contact_email`, então `select("*")` falha com "permission denied".
 * O e-mail de contato do cadastro só sai por `vendor_contact_email()` (analista, admin e Encarregado).
 * Uso: `.select(VENDOR_COLUMNS as "*")`: o cast mantém a mesma tipagem solta que `*` tinha (o
 * parser de tipos do supabase-js não lê string montada em tempo de execução).
 * Coluna nova em `vendors`: acrescente aqui e dê `grant select (coluna)` na migração.
 */
export const VENDOR_COLUMNS = [
  "id", "name", "synthetic_tax_id", "service_category", "tier", "status", "next_review_at", "is_demo",
  "created_by", "created_at", "updated_at", "internal_owner", "solution_type",
  "t_data_type", "t_access_level", "t_business_crit", "t_volume", "tier_score",
  "c_essential_process", "c_hard_to_replace", "c_no_alternative", "c_downtime_over_limit", "c_sensitive_at_scale", "c_regulatory",
  "critical_suggested", "is_critical", "critical_justification", "critical_confirmed_by", "critical_confirmed_at",
  "exit_plan", "executive_owner", "area_id", "business_owner_id", "request_id", "owner_change_reason", "owner_transferred_at",
  "reg_flags", "domain",
  "integration_answer_analyst", "integration_analyst_by", "integration_analyst_at", "integration_answer_vendor", "integration_vendor_at",
  "integration_scenarios", "integration_essential", "integration_override_reason", "integration_effective", "integration_divergent",
  "effective_access_level", "tier_provisional",
  "privacy_role", "privacy_role_parent_id", "privacy_role_note", "privacy_role_by", "privacy_role_at",
].join(", ");

/** Colunas de contato que a 039 tirou da leitura direta (lidas só por função). */
export const PROTECTED_CONTACT_COLUMNS = ["vendors.contact_email", "assessments.contact_name", "assessments.contact_email", "assessments.token_hash"] as const;
