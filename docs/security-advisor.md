# Supabase Security Advisor — revisão de 06/12/2026

Projetos: homologação (`tprm-platform`) e demo (`tprm-demo`). **0 erros** nos dois. Avisos revisados um a um:

| Aviso | Qtde | Decisão |
|---|---|---|
| `anon` executa função `SECURITY DEFINER` (portal: `portal_open`, `portal_save`, `portal_submit`, `portal_actions_open`, `portal_action_submit`) | 5 | **Esperado.** O fornecedor sem conta usa o link mágico; cada função confere o hash SHA-256 do token, validade e revogação, e responde igual para link inválido ou vencido. |
| `anon` executa função `SECURITY DEFINER` (chaves de máquina: `claim_email_outbox`, `mark_email_result`, `external_scan_due`, `record_external_scan_by_key`) | 4 | **Esperado.** O servidor não tem chave `service_role`; usa a chave pública + uma chave própria cujo hash fica no banco. Sem a chave certa, nada acontece. |
| `authenticated` executa função `SECURITY DEFINER` (regras de negócio: aceite, apetite, achados, avaliações, visitantes etc.) | ~55 | **Esperado.** Cada função confere papel, MFA (aal2) e segregação de funções antes de agir; é o desenho "regras no banco". |
| Funções só de rotina ou de SQL Editor (`expire_risk_acceptances`, `rotate_outbox_key`, `rotate_scan_key`, `orphan_auth_users`) e `rls_auto_enable` (da Supabase) | 4–5 | **Corrigido** na migração 029: ninguém executa pela API; pg_cron e SQL Editor continuam funcionando. |
| Proteção de senha vazada (Have I Been Pwned) | 1 | **Risco aceito.** Recurso do plano Pro. Mitigação: MFA TOTP obrigatório, cadastro fechado, senhas geradas em gerenciador. |
