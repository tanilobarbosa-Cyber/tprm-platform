-- =====================================================================
-- TPRM Platform - DEMO: integração entre sistemas e controles
-- obrigatórios da empresa (migrações 030 e 031). 100% FICTÍCIO.
--
-- Monta, pelas mesmas funções que a tela usa (com o papel de cada
-- pessoa), o que a demo precisa mostrar:
--   1. integração entre sistemas em 4 fornecedores fictícios:
--        Tau Transportes   "não" (SaaS usado só pelo navegador)
--        Iota CRM          "sim" (conector com o ERP + API), essencial
--        Sigma Call Center "ainda não sei" -> tier provisório
--        Pi Benefícios     analista "não" x fornecedor "sim" -> divergente
--   2. controle próprio da empresa EMP-IAM-01 (SSO com o IdP corporativo)
--      e três controles obrigatórios: o CISO propõe, o comitê aprova;
--   3. Eta Telecom: avaliação concluída, SSO "não" -> aprovar é recusado,
--      risco aberto para aceite, aceite pela alçada e aprovação com o
--      resultado congelado na decisão;
--   4. Rô Marketing: avaliação concluída com MFA "não" (eliminatório):
--      o painel mostra que só aprova com correção;
--   5. depois da decisão da Eta, o comitê aprova um controle novo
--      (MFA para usuários do cliente) -> lacuna com prazo, sem
--      reprovação automática;
--   6. uma proposta pendente (menor privilégio) na fila do comitê.
--
-- QUEM RODA E EM QUE ORDEM (Supabase > SQL Editor, como dono do banco):
--   a) migrações 20261208000030 e 20261208000031;
--   b) se ainda não rodou: library/biblioteca.sql, seed/demo_seed.sql,
--      seed/demo_roles.sql e seed/demo_areas.sql;
--   c) este arquivo, inteiro.
--   Primeiro na HOMOLOGAÇÃO. Na DEMO só com o ok do Tanilo.
-- Rodar de novo é recusado (o controle EMP-IAM-01 já existe).
-- Para tirar: fornecedores com "Limpar dados de demo" (admin); os
-- controles obrigatórios saem pela tela (CISO ou comitê > Retirar).
-- Nada secreto neste arquivo; só e-mails @example.com.
-- =====================================================================

-- Funções temporárias (só desta sessão), como em demo_ciclo_completo.sql.
create or replace function pg_temp.act_as(p_role text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('role', 'postgres', true);
  if p_role = 'postgres' then
    perform set_config('request.jwt.claims', '', true);
    return null;
  end if;
  select p.user_id into v from public.profiles p join auth.users u on u.id = p.user_id
   where p.role = p_role and p.is_active
   order by (u.email ilike '%@example.com') desc, u.created_at limit 1;
  if v is null then raise exception 'Sem usuário com papel %', p_role; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  return v;
end $$;

create or replace function pg_temp.act_as_user(p_user uuid) returns uuid language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('role', 'authenticated', true);
  return p_user;
end $$;

do $$
declare
  c_eta  constant uuid := 'de4a0000-0000-4000-8000-000000000001';
  c_ro   constant uuid := 'de4a0000-0000-4000-8000-000000000002';
  v_admin uuid; v_eta uuid; v_ro uuid; v_q uuid; v_tier int; v_pos int; v_risk uuid; v_acc uuid; v_dec uuid;
  v_owner uuid; v_level text; v_verdict text; r record; v_msg text;
begin
  -- 0. pre-checks ------------------------------------------------------
  if exists (select 1 from public.controls where code = 'EMP-IAM-01') then
    raise exception 'A carga de integração e controles obrigatórios já foi aplicada (controle EMP-IAM-01 existe).';
  end if;
  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'mandatory_controls') then
    raise exception 'Rode antes as migrações 030 e 031.';
  end if;
  select id into v_eta from public.vendors where is_demo and name = 'Eta Telecom S.A.';
  select id into v_ro from public.vendors where is_demo and name = 'Rô Marketing S.A.';
  if v_eta is null or v_ro is null then
    raise exception 'Fornecedores de demo não encontrados: rode antes demo_seed.sql, demo_roles.sql e demo_areas.sql.';
  end if;
  if not exists (select 1 from public.controls where code = 'TP-IAM-01') then
    raise exception 'Biblioteca não carregada: rode antes supabase/library/biblioteca.sql.';
  end if;
  -- Usuários sintéticos que assinam (CISO, comitê, dono do risco).
  select string_agg(x.email, ', ') into v_msg
    from (values ('ciso@example.com', 'ciso'), ('comite@example.com', 'committee'),
                 ('dono.compras@example.com', 'risk_owner')) x(email, role)
   where not exists (select 1 from auth.users u join public.profiles p on p.user_id = u.id
                      where lower(u.email) = x.email and p.role = x.role and p.is_active);
  if v_msg is not null then
    raise exception 'Faltam usuários sintéticos com papel: %. Crie-os em Authentication > Users (Auto Confirm) e rode antes supabase/seed/demo_roles.sql.', v_msg;
  end if;

  -- 1. integração entre sistemas (analista) ----------------------------
  v_admin := pg_temp.act_as('admin');
  update public.vendors set change_reason = 'Carga da demo: resposta de integração revisada', integration_answer_analyst = 'nao', integration_scenarios = '{}'
   where is_demo and name = 'Tau Transportes S.A.';
  update public.vendors set change_reason = 'Carga da demo: resposta de integração revisada', integration_answer_analyst = 'sim', integration_scenarios = '{conector,api}', integration_essential = true
   where is_demo and name = 'Iota CRM S.A.';
  update public.vendors set change_reason = 'Carga da demo: resposta de integração revisada', integration_answer_analyst = 'nao_sei'
   where is_demo and name = 'Sigma Call Center Ltda';
  update public.vendors set change_reason = 'Carga da demo: resposta de integração revisada', integration_answer_analyst = 'nao'
   where is_demo and name = 'Pi Benefícios Ltda';
  update public.vendors set change_reason = 'Carga da demo: resposta de integração revisada', integration_answer_analyst = 'sim', integration_scenarios = '{saas}'
   where id = v_eta;
  -- the vendor's own answer (as the portal does; simulated here because demo
  -- vendors have no portal login): Pi says it WILL integrate through an API
  perform pg_temp.act_as('postgres');
  perform private.op_set('tprm.vendor_integration', 'on', true);
  perform private.op_set('tprm.vendor_integration_answer', 'sim', true);
  update public.vendors set integration_scenarios = '{api}' where is_demo and name = 'Pi Benefícios Ltda';
  perform private.op_set('tprm.vendor_integration', 'off', true);

  -- 2. controle próprio + controles obrigatórios -----------------------
  perform pg_temp.act_as('admin');
  insert into public.controls (code, domain, title, question, evidence_hint, weight, depth, solution_types, origin)
  values ('EMP-IAM-01', 'acesso', 'SSO com o IdP corporativo',
          'A solução permite login único (SAML 2.0 ou OIDC) com o provedor de identidade da empresa, por exemplo Microsoft Entra ID, sem senha local para os nossos usuários?',
          'Print da configuração de SSO ou documentação do produto com SAML/OIDC', 4, 'essencial', null, 'customizado');

  perform pg_temp.act_as('ciso');
  perform public.propose_mandatory_control('EMP-IAM-01', 'exige_aceite',
    'Login pelo IdP corporativo para cortar o acesso no desligamento e aplicar a política de MFA da empresa.',
    array['saas', 'on_premise', 'ia'], array[1, 2]::smallint[], false, false);
  perform public.propose_mandatory_control('TP-IAM-01', 'eliminatorio',
    'Acesso administrativo sem MFA é inaceitável para a empresa (requisito mínimo de segurança).');
  perform public.propose_mandatory_control('TP-DAD-02', 'exige_aceite',
    'Dados pessoais armazenados no Brasil por decisão de negócio; fora daqui só com aceite e mecanismo do art. 33 da LGPD.',
    null, array[1]::smallint[], true, false);
  perform pg_temp.act_as('committee');
  for r in select id from public.mandatory_controls where status = 'proposto' loop
    perform public.decide_mandatory_control(r.id, true, 'Aprovado pelo comitê de riscos fictício em reunião de demonstração.');
  end loop;

  -- 3. Eta Telecom: SSO não atendido -> aceite pela alçada -> aprovação --
  perform pg_temp.act_as('admin');
  select tier into v_tier from public.vendors where id = v_eta;
  v_q := public.create_questionnaire('Due diligence ISO 27001 - Eta Telecom',
           array(select id from public.frameworks where code = 'ISO27001'), v_tier, 'saas', v_eta, null);
  perform pg_temp.act_as('postgres');
  -- answers loaded directly (the portal flow with files is shown in demo_ciclo_completo.sql)
  insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, sent_at, first_opened_at, last_activity_at, submitted_at, created_by, is_demo)
  values (c_eta, v_q, v_eta, 'Contato Eta (fictício)', 'seguranca.eta@example.com', current_date + 15, 'respondido',
          now() - interval '6 days', now() - interval '5 days', now() - interval '1 day', now() - interval '1 day', v_admin, true);
  insert into public.assessment_answers (assessment_id, position, answer, comment, evidence_note)
  select c_eta, i.position,
         case when i.code = 'EMP-IAM-01' then 'nao' else 'sim' end,
         case when i.code = 'EMP-IAM-01' then 'SSO só no plano Enterprise; contratamos o plano Business (resposta sintética).' end,
         case when i.code = 'EMP-IAM-01' then null else 'Documento sintético de demonstração.' end
    from public.questionnaire_items i where i.questionnaire_id = v_q;

  perform pg_temp.act_as('admin');
  perform public.review_assessment(c_eta, 'iniciar');
  for v_pos in select x.position from public.assessment_answers x where x.assessment_id = c_eta and x.answer = 'sim' loop
    perform public.review_answer(c_eta, v_pos, 'comprova', 'Evidência sintética confere com a pergunta.');
  end loop;
  perform public.review_assessment(c_eta, 'concluir');
  perform pg_temp.act_as('postgres');
  update public.vendors set next_review_at = null where id = v_eta;
  perform pg_temp.act_as('admin');
  for r in select id, title, due_date from public.findings
            where assessment_id = c_eta and status not in ('encerrado', 'descartado') loop
    insert into public.remediation_actions (finding_id, title, owner_party, due_date)
    values (r.id, 'Corrigir: ' || regexp_replace(r.title, '^[A-Z-]+[0-9]+ · ', ''), 'fornecedor', least(r.due_date, current_date + 60));
  end loop;

  -- approving now is refused by the mandatory-control gate (shown on purpose)
  -- migração 051: só o analista decide o fornecedor
  perform pg_temp.act_as('analyst');
  -- 106 (item 35): o papel no tratamento vem antes da decisão
  if (select privacy_role is null from public.vendors where id = v_eta) then
    perform public.set_vendor_privacy_role(v_eta, 'operador', null, 'Classificação inicial da demo (dado fictício)');
  end if;
  begin
    perform public.decide_vendor(c_eta, 'aprovado', 'Tentativa de aprovar sem tratar o controle obrigatório de SSO.');
    raise exception 'ERRO NA CARGA: a trava de controle obrigatório deveria ter recusado.';
  exception when others then
    get stacked diagnostics v_msg = message_text;
    if v_msg not like 'Controle obrigatório não atendido%' then raise; end if;
    raise notice 'Trava funcionando: %', v_msg;
  end;
  perform pg_temp.act_as('admin');

  -- open the risk and accept it through the existing approval levels
  select item_position into v_pos from public.mandatory_status(c_eta) where code = 'EMP-IAM-01';
  v_risk := public.open_mandatory_risk(c_eta, v_pos::smallint);
  perform pg_temp.act_as('postgres');
  select risk_owner_id into v_owner from public.vendor_risks where id = v_risk;
  if v_owner is null then
    select u.id into v_owner from auth.users u where u.email = 'dono.compras@example.com';
    update public.vendor_risks set risk_owner_id = v_owner where id = v_risk;
  end if;
  update public.vendor_risks
     set existing_controls = 'MFA forte no login local, revisão mensal de usuários pelo dono do sistema e desativação no mesmo dia do desligamento.'
   where id = v_risk;
  perform pg_temp.act_as('admin');
  insert into public.risk_acceptances (risk_id, justification, valid_until, compensating_controls)
  values (v_risk,
    'Plano Enterprise com SSO só no próximo ciclo orçamentário; a operação de telecom não pode esperar a troca.',
    current_date + 88, -- até 3 meses: folga para mês curto e para a virada do dia em UTC
    'MFA obrigatório no login local, revisão mensal de acessos com evidência, desligamento no mesmo dia e upgrade para o plano com SSO em até 3 meses.')
  returning id into v_acc;
  -- 103 (R10): segurança acima do limite pede o parecer do CISO antes do comitê.
  if (select needs_ciso_opinion from public.risk_acceptances where id = v_acc) then
    perform pg_temp.act_as('ciso');
    perform public.give_acceptance_opinion(v_acc, 'favoravel',
      'O MFA forte no login local e a revisão mensal cobrem a falta de SSO até a troca do plano (parecer fictício).');
  end if;
  for v_level in select unnest(required_levels) from public.risk_acceptances where id = v_acc loop
    if v_level = 'owner' then
      perform pg_temp.act_as_user(v_owner);
    else
      perform pg_temp.act_as(v_level);
    end if;
    insert into public.acceptance_approvals (acceptance_id, level, decision, note, participants, minutes_ref)
    values (v_acc, v_level, 'aprovado', 'Aceite do controle obrigatório de SSO por 3 meses, com os controles compensatórios descritos.',
            case when v_level = 'committee' then 'Diretoria de Riscos, Diretoria de TI e Jurídico (fictícios)' end,
            case when v_level = 'committee' then 'Ata CR-2026-10 (fictícia)' end);
  end loop;

  perform pg_temp.act_as('analyst');  -- 051
  select s ->> 'computed_verdict' into v_verdict from public.vendor_scorecard(c_eta) s;
  v_dec := public.decide_vendor(c_eta, coalesce(v_verdict, 'aprovado'),
    'Aprovado com o controle obrigatório de SSO aceito formalmente pela alçada, por 3 meses.');
  -- 099 (R2): o risco aceito segue acima do limite, então a decisão é exceção e pede assinatura.
  if (select status from public.vendor_decisions where id = v_dec) = 'pendente' then
    perform pg_temp.act_as('committee');
    perform public.approve_vendor_decision(v_dec, true,
      'Exceção pelo mesmo prazo do aceite do SSO, com os controles compensatórios em vigor.', current_date + 88);
  end if;

  -- 4. Rô Marketing: MFA não (eliminatório) ------------------------------
  perform pg_temp.act_as('postgres');
  update public.vendors set integration_answer_analyst = 'sim', integration_scenarios = '{agente}' where id = v_ro;
  perform pg_temp.act_as('admin');
  select tier into v_tier from public.vendors where id = v_ro;
  v_q := public.create_questionnaire('Due diligence ISO 27001 - Rô Marketing',
           array(select id from public.frameworks where code = 'ISO27001'), v_tier, 'on_premise', v_ro, null);
  perform pg_temp.act_as('postgres');
  insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, sent_at, first_opened_at, last_activity_at, submitted_at, created_by, is_demo)
  values (c_ro, v_q, v_ro, 'Contato Rô (fictício)', 'seguranca.ro@example.com', current_date + 15, 'respondido',
          now() - interval '5 days', now() - interval '4 days', now() - interval '2 days', now() - interval '2 days', v_admin, true);
  insert into public.assessment_answers (assessment_id, position, answer, comment, evidence_note)
  select c_ro, i.position,
         case when i.code = 'TP-IAM-01' then 'nao' else 'sim' end,
         case when i.code = 'TP-IAM-01' then 'Console de administração do agente usa só usuário e senha (resposta sintética).' end,
         case when i.code = 'TP-IAM-01' then null else 'Documento sintético de demonstração.' end
    from public.questionnaire_items i where i.questionnaire_id = v_q;
  perform pg_temp.act_as('admin');
  perform public.review_assessment(c_ro, 'iniciar');
  for v_pos in select x.position from public.assessment_answers x where x.assessment_id = c_ro and x.answer = 'sim' loop
    perform public.review_answer(c_ro, v_pos, 'comprova', 'Evidência sintética confere com a pergunta.');
  end loop;
  perform public.review_assessment(c_ro, 'concluir');

  -- 5. new mandatory control after Eta's decision -> gap -----------------
  perform pg_temp.act_as('ciso');
  perform public.propose_mandatory_control('TP-IAM-02', 'exige_aceite',
    'MFA também para os usuários da empresa dentro do SaaS, não só para administradores.',
    array['saas'], null, false, false);
  perform pg_temp.act_as('committee');
  perform public.decide_mandatory_control(
    (select m.id from public.mandatory_controls m join public.controls c on c.id = m.control_id
      where c.code = 'TP-IAM-02' and m.status = 'proposto'),
    true, 'Aprovado depois de um incidente sintético de conta comprometida em outro fornecedor.');

  -- 6. one proposal waiting in the committee's queue ---------------------
  perform pg_temp.act_as('ciso');
  perform public.propose_mandatory_control('TP-IAM-04', 'exige_aceite',
    'Perfis segregados: administrador separado do usuário comum e revisão de privilégios a cada 6 meses.',
    array['saas', 'on_premise'], array[1, 2]::smallint[], false, false);

  perform pg_temp.act_as('postgres');
  raise notice 'Carga aplicada: integração em 5 fornecedores, 4 controles obrigatórios (1 pendente), Eta aprovada com aceite, Rô com eliminatório, 1 lacuna.';
end $$;
