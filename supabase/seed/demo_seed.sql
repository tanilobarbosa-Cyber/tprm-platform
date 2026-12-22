-- =====================================================================
-- TPRM Platform - DEMO SEED (I1). 100% FICTITIOUS DATA.
-- Company names are invented; CNPJs are fictitious with an INVALID check
-- digit on purpose (so they can never match a real company); e-mails use the
-- reserved example.com domain. Run in Supabase > SQL Editor after
-- migration 002. To remove: Fornecedores > 'Limpar dados de demo' (admin),
-- or: select public.purge_demo_data(); as admin.
-- Re-running is safe: it deletes previous demo rows first.
-- =====================================================================

begin;

-- Allows the cascade through approval signatures of demo vendors (migration 003).
select private.op_set('app.demo_purge', 'on', true);
delete from public.vendor_risks where is_demo; -- since migration 020 risks do not cascade from vendors
delete from public.vendors where is_demo;

insert into public.vendors (name, synthetic_tax_id, service_category, solution_type, internal_owner, contact_email, status, t_data_type, t_access_level, t_business_crit, t_volume, c_essential_process, c_hard_to_replace, c_no_alternative, c_downtime_over_limit, c_sensitive_at_scale, c_regulatory, is_critical, critical_justification, exit_plan, executive_owner, is_demo, created_at) values
  ('Alfa Cloud Ltda', '00.000.000/0001-00', 'Integração via API', 'api', 'Gerência Financeira (fictícia)', 'contato.01@example.com', 'planejado', 'nenhum', 'dados', 'baixa', 'baixo', false, true, true, false, false, false, false, null, null, null, true, now() - interval '8 months' - interval '18 days'),
  ('Beta Folha S.A.', '00.001.000/0001-07', 'Integração via API', 'api', 'Gerência Financeira (fictícia)', 'contato.02@example.com', 'em_due_diligence', 'sensivel', 'nenhum', 'media', 'medio', false, false, false, false, false, false, false, null, null, null, true, now() - interval '8 months' - interval '12 days'),
  ('Gama Logística Ltda', '00.002.000/0001-14', 'Troca de arquivos', 'arquivo', 'Facilities (fictícia)', 'contato.03@example.com', 'em_contratacao', 'pessoal', 'dados', 'alta', 'baixo', true, true, true, true, false, true, true, 'Confirmado no comitê de riscos fictício: processo essencial e difícil substituição.', 'Plano fictício: migrar para fornecedor alternativo em 90 dias, com exportação completa dos dados.', 'Diretoria fictícia', true, now() - interval '4 months' - interval '20 days'),
  ('Delta Pagamentos S.A.', '00.003.000/0001-21', 'Troca de arquivos', 'arquivo', 'Facilities (fictícia)', 'contato.04@example.com', 'ativo', 'pessoal', 'dados', 'alta', 'alto', true, false, false, true, false, false, true, 'Confirmado no comitê de riscos fictício: processo essencial e difícil substituição.', null, 'Diretoria fictícia', true, now() - interval '2 months' - interval '2 days'),
  ('Épsilon Analytics Ltda', '00.004.000/0001-28', 'Troca de arquivos', 'arquivo', 'Gerência de RH (fictícia)', 'contato.05@example.com', 'ativo', 'pessoal', 'nenhum', 'alta', 'medio', true, false, false, true, false, false, true, 'Confirmado no comitê de riscos fictício: processo essencial e difícil substituição.', null, 'Diretoria fictícia', true, now() - interval '8 months' - interval '19 days'),
  ('Zeta Backup Ltda', '00.005.000/0001-35', 'Add-on', 'addon', 'Gerência de RH (fictícia)', 'contato.06@example.com', 'ativo', 'pessoal', 'nenhum', 'media', 'baixo', false, false, true, false, false, false, false, null, null, null, true, now() - interval '1 months' - interval '7 days'),
  ('Eta Telecom S.A.', '00.006.000/0001-42', 'SaaS', 'saas', 'Facilities (fictícia)', 'contato.07@example.com', 'ativo', 'pessoal', 'nenhum', 'alta', 'baixo', true, true, false, true, false, false, false, null, null, null, true, now() - interval '9 months' - interval '7 days'),
  ('Teta Segurança Ltda', '00.007.000/0001-49', 'Conector de ERP', 'conector', 'Gerência Financeira (fictícia)', 'contato.08@example.com', 'em_offboarding', 'sensivel', 'dados', 'media', 'medio', false, true, false, false, false, false, false, null, null, null, true, now() - interval '8 months' - interval '1 days'),
  ('Iota CRM S.A.', '00.008.000/0001-56', 'Conector de ERP', 'conector', 'Jurídico (fictícia)', 'contato.09@example.com', 'encerrado', 'nenhum', 'nenhum', 'baixa', 'baixo', false, false, false, false, false, false, false, null, null, null, true, now() - interval '1 months' - interval '18 days'),
  ('Kapa Limpeza Ltda', '00.009.000/0001-63', 'Troca de arquivos', 'arquivo', 'Compras (fictícia)', 'contato.10@example.com', 'planejado', 'pessoal', 'dados', 'baixa', 'baixo', false, true, true, false, false, false, false, null, null, null, true, now() - interval '11 months' - interval '19 days'),
  ('Lambda IA Ltda', '00.010.000/0001-70', 'Prestação de serviço', 'servico', 'Gerência de TI (fictícia)', 'contato.11@example.com', 'em_due_diligence', 'nenhum', 'nenhum', 'baixa', 'alto', false, false, false, false, false, false, false, null, null, null, true, now() - interval '9 months' - interval '13 days'),
  ('Mi Consultoria S.A.', '00.011.000/0001-77', 'Prestação de serviço', 'servico', 'Marketing (fictícia)', 'contato.12@example.com', 'em_contratacao', 'pessoal', 'dados', 'baixa', 'baixo', false, false, true, false, false, false, false, null, null, null, true, now() - interval '5 months' - interval '25 days'),
  ('Ni Assinaturas Ltda', '00.012.000/0001-84', 'Prestação de serviço', 'servico', 'Compras (fictícia)', 'contato.13@example.com', 'ativo', 'pessoal', 'dados', 'media', 'alto', false, false, true, false, false, false, false, null, null, null, true, now() - interval '3 months' - interval '1 days'),
  ('Xi Data Center S.A.', '00.013.000/0001-91', 'Software on-premise', 'on_premise', 'Gerência de TI (fictícia)', 'contato.14@example.com', 'ativo', 'sensivel', 'logico', 'media', 'alto', false, true, false, false, true, false, false, null, null, null, true, now() - interval '12 months' - interval '21 days'),
  ('Ômicron ERP Conectores Ltda', '00.014.000/0001-98', 'Troca de arquivos', 'arquivo', 'Jurídico (fictícia)', 'contato.15@example.com', 'ativo', 'pessoal', 'nenhum', 'baixa', 'alto', false, true, false, false, false, false, false, null, null, null, true, now() - interval '0 months' - interval '15 days'),
  ('Pi Benefícios Ltda', '00.015.000/0001-05', 'Integração via API', 'api', 'Facilities (fictícia)', 'contato.16@example.com', 'ativo', 'sensivel', 'dados', 'media', 'alto', false, false, false, false, true, false, false, null, null, null, true, now() - interval '12 months' - interval '19 days'),
  ('Rô Marketing S.A.', '00.016.000/0001-12', 'Software on-premise', 'on_premise', 'Gerência de RH (fictícia)', 'contato.17@example.com', 'em_offboarding', 'sensivel', 'logico', 'baixa', 'baixo', false, false, false, false, false, false, false, null, null, null, true, now() - interval '11 months' - interval '27 days'),
  ('Sigma Call Center Ltda', '00.017.000/0001-19', 'SaaS', 'saas', 'Marketing (fictícia)', 'contato.18@example.com', 'em_offboarding', 'sensivel', 'nenhum', 'baixa', 'alto', false, false, false, false, true, false, false, null, null, null, true, now() - interval '4 months' - interval '10 days'),
  ('Tau Transportes S.A.', '00.018.000/0001-26', 'SaaS', 'saas', 'Gerência de RH (fictícia)', 'contato.19@example.com', 'planejado', 'pessoal', 'dados', 'alta', 'baixo', true, false, false, false, false, false, false, null, null, null, true, now() - interval '3 months' - interval '19 days'),
  ('Ípsilon Treinamentos Ltda', '00.019.000/0001-30', 'Software on-premise', 'on_premise', 'Marketing (fictícia)', 'contato.20@example.com', 'em_due_diligence', 'pessoal', 'nenhum', 'baixa', 'medio', false, true, true, false, false, false, false, null, null, null, true, now() - interval '10 months' - interval '12 days'),
  ('Fi Cobrança Ltda', '00.020.000/0001-40', 'Troca de arquivos', 'arquivo', 'Marketing (fictícia)', 'contato.21@example.com', 'em_contratacao', 'pessoal', 'dados', 'baixa', 'medio', false, false, true, false, false, false, false, null, null, null, true, now() - interval '9 months' - interval '10 days'),
  ('Qui Saúde Ocupacional S.A.', '00.021.000/0001-47', 'Solução de IA', 'ia', 'Compras (fictícia)', 'contato.22@example.com', 'ativo', 'pessoal', 'dados', 'media', 'baixo', false, true, true, false, false, false, false, null, null, null, true, now() - interval '9 months' - interval '17 days'),
  ('Psi Impressão Ltda', '00.022.000/0001-54', 'Add-on', 'addon', 'Facilities (fictícia)', 'contato.23@example.com', 'ativo', 'nenhum', 'dados', 'alta', 'medio', true, false, false, false, false, false, false, null, null, null, true, now() - interval '7 months' - interval '25 days'),
  ('Ômega Arquivos S.A.', '00.023.000/0001-61', 'Integração via API', 'api', 'Operações (fictícia)', 'contato.24@example.com', 'ativo', 'pessoal', 'dados', 'media', 'alto', false, true, false, false, false, false, false, null, null, null, true, now() - interval '8 months' - interval '13 days'),
  ('Aurora Facilities Ltda', '00.024.000/0001-68', 'Troca de arquivos', 'arquivo', 'Gerência de RH (fictícia)', 'contato.25@example.com', 'ativo', 'pessoal', 'logico', 'baixa', 'baixo', false, false, false, false, false, false, false, null, null, null, true, now() - interval '2 months' - interval '8 days');

insert into public.vendor_risks (vendor_id, title, category, likelihood, impact, existing_controls, residual_likelihood, residual_impact, response, owner_name, due_date, status, created_at)
select v.id, r.title, r.category, r.l, r.i, r.ctrl, r.rl, r.ri, r.resp, r.owner, r.due, r.status, r.created_at
from (values
  ('Alfa Cloud Ltda', 'Dependência sem plano de saída', 'concentracao', 2, 3, 'Controles fictícios informados pelo fornecedor.', 1, 2, 'evitar', 'Jurídico', current_date + 119, 'aberto', now() - interval '3 months' - interval '14 days'),
  ('Alfa Cloud Ltda', 'Chave de API estática sem rotação', 'seguranca', 4, 2, 'Controles fictícios informados pelo fornecedor.', 2, 2, 'tratar', 'DPO', current_date + 19, 'em_tratamento', now() - interval '5 months' - interval '3 days'),
  ('Gama Logística Ltda', 'Logs retidos só 30 dias', 'seguranca', 3, 4, 'Controles fictícios informados pelo fornecedor.', 3, 3, 'evitar', 'Financeiro', current_date + 116, 'aberto', now() - interval '3 months' - interval '5 days'),
  ('Gama Logística Ltda', 'Sem MFA no painel administrativo', 'seguranca', 5, 5, 'Controles fictícios informados pelo fornecedor.', 3, 4, 'tratar', 'Seg. TI', current_date + 38, 'aberto', now() - interval '5 months' - interval '12 days'),
  ('Gama Logística Ltda', 'Modelo de IA treinado com nossos dados', 'privacidade', 4, 2, 'Controles fictícios informados pelo fornecedor.', 2, 2, 'tratar', 'Financeiro', current_date + 81, 'encerrado', now() - interval '7 months' - interval '4 days'),
  ('Delta Pagamentos S.A.', 'DMARC sem política de bloqueio', 'seguranca', 3, 5, 'Controles fictícios informados pelo fornecedor.', 3, 4, 'transferir', 'RH', current_date + 99, 'encerrado', now() - interval '4 months' - interval '17 days'),
  ('Delta Pagamentos S.A.', 'Suboperador fora do Brasil sem cláusula padrão', 'privacidade', 2, 2, 'Controles fictícios informados pelo fornecedor.', 2, 2, 'tratar', 'DPO', current_date + 91, 'em_tratamento', now() - interval '7 months' - interval '0 days'),
  ('Épsilon Analytics Ltda', 'Sem MFA no painel administrativo', 'seguranca', 4, 4, 'Controles fictícios informados pelo fornecedor.', 2, 3, 'tratar', 'Financeiro', current_date + 1, 'aberto', now() - interval '7 months' - interval '26 days'),
  ('Épsilon Analytics Ltda', 'Chave de API estática sem rotação', 'seguranca', 2, 3, 'Controles fictícios informados pelo fornecedor.', 1, 3, 'evitar', 'RH', current_date + 47, 'aberto', now() - interval '9 months' - interval '13 days'),
  ('Épsilon Analytics Ltda', 'Dependência sem plano de saída', 'concentracao', 3, 3, 'Controles fictícios informados pelo fornecedor.', 3, 3, 'transferir', 'RH', current_date + 92, 'em_tratamento', now() - interval '7 months' - interval '3 days'),
  ('Eta Telecom S.A.', 'Único fornecedor do processo de folha', 'concentracao', 2, 2, 'Controles fictícios informados pelo fornecedor.', 2, 2, 'transferir', 'Financeiro', current_date + 99, 'encerrado', now() - interval '0 months' - interval '21 days'),
  ('Eta Telecom S.A.', 'DMARC sem política de bloqueio', 'seguranca', 2, 2, 'Controles fictícios informados pelo fornecedor.', 2, 2, 'tratar', 'DPO', current_date + 29, 'aberto', now() - interval '8 months' - interval '14 days'),
  ('Teta Segurança Ltda', 'Chave de API estática sem rotação', 'seguranca', 3, 3, 'Controles fictícios informados pelo fornecedor.', 2, 3, 'transferir', 'Seg. TI', current_date + 82, 'aberto', now() - interval '2 months' - interval '12 days'),
  ('Teta Segurança Ltda', 'Dependência sem plano de saída', 'concentracao', 2, 5, 'Controles fictícios informados pelo fornecedor.', 2, 5, 'tratar', 'DPO', current_date + 104, 'encerrado', now() - interval '3 months' - interval '9 days'),
  ('Teta Segurança Ltda', 'Add-on envia dados para fora sem contrato', 'privacidade', 3, 2, 'Controles fictícios informados pelo fornecedor.', 3, 1, 'tratar', 'RH', current_date + -8, 'aberto', now() - interval '7 months' - interval '16 days'),
  ('Iota CRM S.A.', 'Dependência sem plano de saída', 'concentracao', 2, 5, 'Controles fictícios informados pelo fornecedor.', 2, 5, 'tratar', 'Compras', current_date + 41, 'encerrado', now() - interval '6 months' - interval '4 days'),
  ('Iota CRM S.A.', 'Sem RIPD para dado sensível', 'privacidade', 4, 5, 'Controles fictícios informados pelo fornecedor.', 3, 4, 'tratar', 'Seg. TI', current_date + 5, 'encerrado', now() - interval '8 months' - interval '6 days'),
  ('Kapa Limpeza Ltda', 'Chave de API estática sem rotação', 'seguranca', 4, 2, 'Controles fictícios informados pelo fornecedor.', 2, 2, 'tratar', 'Compras', current_date + 19, 'aberto', now() - interval '4 months' - interval '19 days'),
  ('Kapa Limpeza Ltda', 'Certificação ISO vencida', 'regulatorio', 3, 4, 'Controles fictícios informados pelo fornecedor.', 1, 4, 'evitar', 'Seg. TI', current_date + 44, 'encerrado', now() - interval '1 months' - interval '20 days'),
  ('Kapa Limpeza Ltda', 'Único fornecedor do processo de folha', 'concentracao', 5, 4, 'Controles fictícios informados pelo fornecedor.', 1, 3, 'tratar', 'DPO', current_date + 47, 'aberto', now() - interval '11 months' - interval '14 days'),
  ('Lambda IA Ltda', 'Dependência sem plano de saída', 'concentracao', 4, 4, 'Controles fictícios informados pelo fornecedor.', 1, 4, 'tratar', 'Compras', current_date + 6, 'aberto', now() - interval '8 months' - interval '27 days'),
  ('Mi Consultoria S.A.', 'Risco de descontinuidade do serviço (saúde financeira fraca)', 'continuidade', 2, 5, 'Controles fictícios informados pelo fornecedor.', 1, 5, 'tratar', 'Compras', current_date + 97, 'aberto', now() - interval '4 months' - interval '26 days'),
  ('Mi Consultoria S.A.', 'Backup sem teste de restauração', 'continuidade', 3, 3, 'Controles fictícios informados pelo fornecedor.', 1, 2, 'transferir', 'Seg. TI', current_date + 51, 'em_tratamento', now() - interval '4 months' - interval '11 days'),
  ('Mi Consultoria S.A.', 'Suboperador fora do Brasil sem cláusula padrão', 'privacidade', 5, 4, 'Controles fictícios informados pelo fornecedor.', 1, 3, 'tratar', 'Seg. TI', current_date + 47, 'aberto', now() - interval '1 months' - interval '19 days'),
  ('Ni Assinaturas Ltda', 'Único fornecedor do processo de folha', 'concentracao', 3, 4, 'Controles fictícios informados pelo fornecedor.', 2, 3, 'tratar', 'Financeiro', current_date + 11, 'em_tratamento', now() - interval '4 months' - interval '16 days'),
  ('Ni Assinaturas Ltda', 'Chave de API estática sem rotação', 'seguranca', 4, 5, 'Controles fictícios informados pelo fornecedor.', 3, 5, 'tratar', 'Jurídico', current_date + 29, 'aberto', now() - interval '10 months' - interval '12 days'),
  ('Ni Assinaturas Ltda', 'Acesso remoto com conta compartilhada', 'seguranca', 3, 4, 'Controles fictícios informados pelo fornecedor.', 2, 3, 'tratar', 'Jurídico', current_date + 33, 'em_tratamento', now() - interval '9 months' - interval '19 days'),
  ('Ômicron ERP Conectores Ltda', 'Suboperador fora do Brasil sem cláusula padrão', 'privacidade', 5, 3, 'Controles fictícios informados pelo fornecedor.', 4, 3, 'transferir', 'Financeiro', current_date + 17, 'aberto', now() - interval '11 months' - interval '0 days'),
  ('Ômicron ERP Conectores Ltda', 'Risco de descontinuidade do serviço (saúde financeira fraca)', 'continuidade', 2, 5, 'Controles fictícios informados pelo fornecedor.', 1, 4, 'evitar', 'RH', current_date + -8, 'encerrado', now() - interval '3 months' - interval '27 days'),
  ('Pi Benefícios Ltda', 'Único fornecedor do processo de folha', 'concentracao', 5, 3, 'Controles fictícios informados pelo fornecedor.', 4, 3, 'tratar', 'RH', current_date + 50, 'aberto', now() - interval '7 months' - interval '20 days'),
  ('Pi Benefícios Ltda', 'Sem MFA no painel administrativo', 'seguranca', 3, 4, 'Controles fictícios informados pelo fornecedor.', 2, 3, 'tratar', 'Compras', current_date + 49, 'aberto', now() - interval '5 months' - interval '17 days'),
  ('Pi Benefícios Ltda', 'Acesso remoto com conta compartilhada', 'seguranca', 2, 3, 'Controles fictícios informados pelo fornecedor.', 1, 2, 'transferir', 'Seg. TI', current_date + 34, 'aberto', now() - interval '6 months' - interval '13 days'),
  ('Rô Marketing S.A.', 'Add-on envia dados para fora sem contrato', 'privacidade', 2, 4, 'Controles fictícios informados pelo fornecedor.', 2, 4, 'transferir', 'DPO', current_date + 104, 'aberto', now() - interval '4 months' - interval '13 days'),
  ('Rô Marketing S.A.', 'Risco de descontinuidade do serviço (saúde financeira fraca)', 'continuidade', 5, 2, 'Controles fictícios informados pelo fornecedor.', 4, 2, 'transferir', 'DPO', current_date + 99, 'aberto', now() - interval '9 months' - interval '17 days'),
  ('Sigma Call Center Ltda', 'Modelo de IA treinado com nossos dados', 'privacidade', 4, 4, 'Controles fictícios informados pelo fornecedor.', 4, 4, 'transferir', 'Jurídico', current_date + 0, 'em_tratamento', now() - interval '0 months' - interval '23 days'),
  ('Tau Transportes S.A.', 'Risco de descontinuidade do serviço (saúde financeira fraca)', 'continuidade', 3, 5, 'Controles fictícios informados pelo fornecedor.', 3, 4, 'evitar', 'Financeiro', current_date + 99, 'aberto', now() - interval '4 months' - interval '24 days'),
  ('Ípsilon Treinamentos Ltda', 'Atraso recorrente no SLA de suporte', 'continuidade', 3, 2, 'Controles fictícios informados pelo fornecedor.', 3, 2, 'evitar', 'Compras', current_date + -10, 'aberto', now() - interval '8 months' - interval '13 days'),
  ('Ípsilon Treinamentos Ltda', 'Dependência sem plano de saída', 'concentracao', 4, 2, 'Controles fictícios informados pelo fornecedor.', 3, 1, 'transferir', 'Jurídico', current_date + 7, 'encerrado', now() - interval '5 months' - interval '20 days'),
  ('Ípsilon Treinamentos Ltda', 'Sem RIPD para dado sensível', 'privacidade', 5, 3, 'Controles fictícios informados pelo fornecedor.', 4, 2, 'evitar', 'Jurídico', current_date + 117, 'em_tratamento', now() - interval '7 months' - interval '13 days'),
  ('Ômega Arquivos S.A.', 'Certificação ISO vencida', 'regulatorio', 5, 4, 'Controles fictícios informados pelo fornecedor.', 3, 4, 'tratar', 'Compras', current_date + 29, 'aberto', now() - interval '1 months' - interval '23 days'),
  ('Ômega Arquivos S.A.', 'Logs retidos só 30 dias', 'seguranca', 3, 3, 'Controles fictícios informados pelo fornecedor.', 1, 3, 'tratar', 'DPO', current_date + 5, 'em_tratamento', now() - interval '4 months' - interval '7 days'),
  ('Ômega Arquivos S.A.', 'Incidente de segurança público recente', 'seguranca', 4, 3, 'Controles fictícios informados pelo fornecedor.', 3, 2, 'evitar', 'Seg. TI', current_date + 50, 'aberto', now() - interval '0 months' - interval '17 days'),
  ('Aurora Facilities Ltda', 'DMARC sem política de bloqueio', 'seguranca', 2, 5, 'Controles fictícios informados pelo fornecedor.', 2, 4, 'evitar', 'DPO', current_date + 18, 'aberto', now() - interval '9 months' - interval '9 days'),
  ('Aurora Facilities Ltda', 'Único fornecedor do processo de folha', 'concentracao', 2, 3, 'Controles fictícios informados pelo fornecedor.', 1, 3, 'evitar', 'Jurídico', current_date + 113, 'aberto', now() - interval '7 months' - interval '14 days')
) as r(vname, title, category, l, i, ctrl, rl, ri, resp, owner, due, status, created_at)
join public.vendors v on v.name = r.vname and v.is_demo;

-- Offboarding (migração 041): fornecedor encerrado não tem risco aberto (Iota), e a Sigma
-- fica em offboarding com um risco em tratamento, para a demo mostrar o bloqueio.
-- Riscos encerrados ganham motivo e evidência fictícios. Só roda se a 041 já foi aplicada.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'vendor_risks' and column_name = 'closure_reason') then
    update public.vendor_risks r
       set closed_at = r.created_at + interval '30 days',
           closure_reason = case when v.status = 'encerrado'
                                 then 'Contrato encerrado; acessos revogados e dados devolvidos (fictício)'
                                 else 'Controle implantado e validado pelo analista (fictício)' end,
           closure_evidence = case when v.status = 'encerrado' then 'Certificado de destruição de dados DEMO-001 (fictício)' end
      from public.vendors v
     where v.id = r.vendor_id and r.is_demo and r.status = 'encerrado' and r.closure_reason is null;
  end if;
end $$;

-- A few more critical vendors (highest tier score), some without exit plan,
-- so the "críticos sem plano de saída" indicator has data.
update public.vendors
set c_essential_process = true, c_hard_to_replace = true, is_critical = true,
    critical_justification = 'Confirmado no comitê de riscos fictício: processo essencial e difícil substituição.',
    executive_owner = 'Diretoria fictícia'
where id in (
  select id from public.vendors
  where is_demo and not is_critical
  order by tier_score desc nulls last, name
  limit 4
);

-- Some reassessments already overdue, so the indicator has data.
update public.vendors
set next_review_at = current_date - (10 + (ascii(name) % 50))
where id in (
  select id from public.vendors where is_demo and tier is not null and status = 'ativo'
  order by name limit 3
);

-- Two accepted risks and one pending acceptance (trusted SQL Editor path).
with low as (
  select r.id from public.vendor_risks r join public.vendors v on v.id = r.vendor_id
  where v.is_demo and r.residual_score between 3 and 9 and r.status <> 'encerrado'
  order by r.residual_score, r.title limit 3
), numbered as (select id, row_number() over () as n from low)
insert into public.risk_acceptances (risk_id, justification, valid_until, status, decided_at, decision_note)
select id,
       'Risco residual baixo e custo de tratamento desproporcional (justificativa fictícia).',
       current_date + 180,
       case when n < 3 then 'aprovado' else 'pendente' end,
       case when n < 3 then now() end,
       case when n < 3 then 'Aprovado pelo gestor fictício.' end
from numbered;

-- Integração entre sistemas (migração 030): same rule as the migration's
-- backfill, so the demo tiers do not change (nenhum -> nao; dados/logico -> sim).
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'vendors' and column_name = 'integration_answer_analyst') then
    update public.vendors
       set integration_answer_analyst = case t_access_level when 'nenhum' then 'nao' else 'sim' end
     where is_demo and t_access_level is not null and integration_answer_analyst is null;
  end if;
end $$;

commit;

select count(*) as demo_vendors from public.vendors where is_demo;
