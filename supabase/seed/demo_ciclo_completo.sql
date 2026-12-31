-- =====================================================================
-- TPRM Platform - DEMO: ciclo completo de uma avaliação. 100% FICTÍCIO.
--
-- Monta, pelas mesmas funções que a tela usa (com o papel de cada
-- pessoa), o ciclo do fornecedor fictício "Épsilon Analytics Ltda":
--   1. analista monta o questionário LGPD (tier 2, 13 perguntas desde a
--      migração 054) e envia o convite;
--   2. respostas do fornecedor (Sim, Parcial, Não, N/A e pergunta de
--      entrada "Não" na 11) e 5 PDFs sintéticos. Desde a S1 (migração 055)
--      não há resposta anônima: a carga grava as respostas pelo caminho
--      confiável do SQL Editor (passa pelas mesmas travas do banco e fica
--      na trilha como carga), porque o contato fictício não faz login;
--   3. analista classifica cada evidência (comprova, só declara,
--      insuficiente, contradiz) e registra a nota externa com fatos
--      sintéticos (example.com não é analisado de verdade);
--   4. avaliação concluída: achados com SLA por severidade e uma ação
--      de correção por achado;
--   5. fornecedor envia a correção de um achado; outra pessoa valida
--      com checklist e o achado encerra;
--   6. scorecard dá "vetado"; analista pede exceção (condicional A) e
--      só o comitê aprova, com validade;
--   7. um achado vira risco no registro; aceite com alçada (dono do
--      risco + comitê, acima do apetite) e carta congelada com SHA-256;
--   8. um segundo fornecedor (Beta Folha) fica com questionário enviado.
--
-- ANTES: suba os 5 PDFs sintéticos de docs/demo/evidencias no bucket
-- "evidencias", nos caminhos q/de3a0000-0000-4000-8000-000000000001/<n>/
-- (n = posição da pergunta: 1, 2, 3, 5 e 10; veja docs/demo/evidencias/README.md).
-- Depois rode este arquivo inteiro no SQL Editor do projeto da DEMO.
-- Pré-requisitos: seeds demo_seed, demo_roles e demo_areas aplicados.
-- Rodar de novo é recusado (a avaliação de id fixo já existe).
-- Nada secreto neste arquivo; só e-mails @example.com.
-- =====================================================================

-- Funções temporárias (só desta sessão): agem com o papel de cada pessoa,
-- para que as regras do banco (alçada, segregação, prazos) valham na carga.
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
  c_a constant uuid := 'de3a0000-0000-4000-8000-000000000001';
  c_contact constant uuid := 'de3c0000-0000-4000-8000-000000000001';
  v_admin uuid; v_vendor uuid; v_q uuid; v_token text; v_link text; r record;
  v_items jsonb; v_files jsonb; v_f record; v_finding uuid; v_action uuid; v_risk uuid; v_acc uuid; v_dec uuid;
  v_pos int; v_missing int;
begin
  -- 0. pre-checks ------------------------------------------------------
  if exists (select 1 from public.assessments where id = c_a) then
    raise exception 'A carga de avaliação da demo já foi aplicada (avaliação % existe).', c_a;
  end if;
  select id into v_vendor from public.vendors where is_demo and name = 'Épsilon Analytics Ltda';
  if v_vendor is null then
    raise exception 'Fornecedor de demo "Épsilon Analytics Ltda" não encontrado: rode antes o seed de demonstração.';
  end if;
  v_files := '[
    {"pos":1,"file":5,"name":"mfa-administradores-epsilon.pdf","sha":"e730686fda5e0d1e409cc3f36cd878f941966e52114235f8eaac6194d70b8d12"},
    {"pos":2,"file":1,"name":"politica-seguranca-epsilon.pdf","sha":"537d352acc3f6e266ca0c64a2cba58930886e35d489bf13462d27a0f0d6f1b68"},
    {"pos":3,"file":2,"name":"inventario-dados-epsilon.pdf","sha":"0725a8d7da0fc38b57f56d995eaeeb8271b819781b8d8e01e4cf45219ffbe746"},
    {"pos":5,"file":4,"name":"relatorio-tls-epsilon.pdf","sha":"04861f20fa5de56e5e26466006d9be0840f1683b0f49c4c29262e39bfb9b8002"},
    {"pos":10,"file":9,"name":"aviso-privacidade-epsilon.pdf","sha":"a84857c8385ea9587ec22ed8074cf9895f93ae41dd476f3b23b37e737809df1c"}]';
  select count(*) into v_missing from jsonb_array_elements(v_files) e
   where not exists (select 1 from storage.objects o where o.bucket_id = 'evidencias'
     and o.name = format('q/%s/%s/de3e0000-0000-4000-8000-%s.pdf', c_a, e->>'pos', lpad(e->>'file', 12, '0')));
  if v_missing > 0 then
    raise exception 'Faltam % arquivo(s) de evidência no Storage (bucket evidencias, pasta q/%/...). Suba os PDFs antes.', v_missing, c_a;
  end if;

  -- 1. analyst builds the questionnaire and sends it ------------------
  v_admin := pg_temp.act_as('admin');
  v_q := public.create_questionnaire('Due diligence LGPD - Épsilon Analytics',
           array(select id from public.frameworks where code = 'LGPD'), 2, 'arquivo', v_vendor, null);
  -- fixed id so the evidence paths in Storage are known in advance
  perform pg_temp.act_as('postgres');
  insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, created_by)
  values (c_a, v_q, v_vendor, 'Contato Épsilon (fictício)', 'seguranca.epsilon@example.com', current_date + 15, v_admin);
  perform pg_temp.act_as('admin');
  v_token := public.send_assessment(c_a);
  select jsonb_agg(position order by position) into v_items from public.questionnaire_items where questionnaire_id = v_q;
  if jsonb_array_length(v_items) <> 13 then
    raise exception 'Esperava 13 perguntas no questionário LGPD tier 2, veio %', jsonb_array_length(v_items);
  end if;

  -- 2. vendor answers (trusted load path: same database rules, no anonymous portal)
  perform pg_temp.act_as('postgres');
  insert into public.assessment_answers (assessment_id, position, answer, comment, evidence_note, na_justification, gate_answer, detail) values
    (c_a, 1, 'sim', null, 'Extração da console de identidade com MFA para os administradores.', null, null, null),
    (c_a, 2, 'sim', null, 'Política de segurança v3.2 aprovada pela diretoria.', null, null, null),
    (c_a, 3, 'parcial', 'Inventário existe, classificação em andamento.', 'Planilha de inventário de dados.', null, null, null),
    (c_a, 4, 'nao', 'Não temos lista formal das regiões de nuvem e suporte.', null, null, null, null),
    (c_a, 5, 'sim', null, 'Relatório de teste TLS do ambiente de produção.', null, null, null),
    (c_a, 6, 'nao', 'Banco de dados sem criptografia em repouso; previsto para 2027.', null, null, null, null),
    (c_a, 7, 'nao', 'O contrato padrão não define prazo de aviso de incidente.', null, null, null, null),
    (c_a, 8, 'nao', 'Aceitamos confidencialidade, mas não direito de auditoria.', null, null, null, null),
    (c_a, 9, 'nao', 'Encarregado ainda não nomeado.', null, null, null, null),
    (c_a, 10, 'sim', null, 'Aviso de privacidade publicado no site.', null, null, null),
    -- 061: entrada "Não" na transferência internacional; o banco grava N/A com justificativa automática
    (c_a, 11, 'na', null, null, 'Pergunta de entrada respondida "Não": ' || (select gate_question from public.questionnaire_items where questionnaire_id = v_q and position = 11), 'nao', null),
    (c_a, 12, 'na', null, null, 'O serviço não trata dados de saúde nem prontuário (resposta sintética).', null, null),
    (c_a, 13, 'nao', 'Sem procedimento formal de devolução e eliminação.', null, null, null, null);

  -- evidence files (uploaded to Storage beforehand; registered here)
  insert into public.answer_evidence_files (assessment_id, position, vendor_id, object_path, file_name, mime, size_bytes, sha256, uploaded_by)
  select c_a, (e->>'pos')::int, v_vendor, o.name, e->>'name', 'application/pdf',
         (o.metadata->>'size')::int, e->>'sha', v_admin
    from jsonb_array_elements(v_files) e
    join storage.objects o on o.bucket_id = 'evidencias'
     and o.name = format('q/%s/%s/de3e0000-0000-4000-8000-%s.pdf', c_a, e->>'pos', lpad(e->>'file', 12, '0'));

  -- same check as the vendor's "Enviar respostas" (assessment_submit_check), then submit
  perform public.assessment_submit_check(c_a);
  update public.assessments set status = 'respondido', submitted_at = now(), last_activity_at = now() where id = c_a;

  -- 3. analyst reviews: declared x proven, plus the outside-in view -----
  perform pg_temp.act_as('admin');
  perform public.review_assessment(c_a, 'iniciar');
  perform public.review_answer(c_a, 1, 'comprova', 'Console mostra MFA obrigatório no painel, na VPN e no banco para os 6 administradores.');
  perform public.review_answer(c_a, 2, 'comprova', 'Política assinada, versionada e dentro do prazo de revisão anual.');
  perform public.review_answer(c_a, 3, 'insuficiente', 'Inventário sem classificação em 9 de 14 bases: não comprova o controle.');
  perform public.review_answer(c_a, 5, 'contradiz', 'O próprio relatório mostra TLS 1.0 e 1.1 habilitados; a nota externa confirma.');
  perform public.review_answer(c_a, 10, 'so_declara', 'Aviso de privacidade público não prova o tratamento conforme instrução do cliente.');
  -- N/A pede parecer (053); o da pergunta de entrada só sai do bloqueio com "aceito" (061)
  perform public.review_answer(c_a, 11, 'na_aceito', 'Contrato e nota externa mostram operação só no Brasil; sem transferência internacional.');
  perform public.review_answer(c_a, 12, 'na_aceito', 'Escopo do contrato não inclui dados de saúde.');
  perform pg_temp.act_as('postgres');
  update public.vendors set domain = 'epsilon.example.com' where id = v_vendor and domain is distinct from 'epsilon.example.com'; -- na homologação o teste de tela deixou example.com
  perform pg_temp.act_as('admin');
  perform public.record_external_scan(v_vendor, 'epsilon.example.com', '{
    "email": {"spf": "soft", "dmarc": "none"},
    "tls": {"reachable": true, "cert_valid": true, "hostname_ok": true, "protocol": "TLSv1.1", "days_left": 40},
    "http": {"https_ok": true, "redirects_https": true, "hsts_max_age": 0, "csp": false, "frame_protection": true, "nosniff": true},
    "surface": {"subdomains": 12, "sensitive": ["vpn.epsilon.example.com"]},
    "dnssec": {"available": true, "signed": false},
    "observacao": "Fatos sintéticos de demonstração: example.com não é analisado de verdade."}');
  perform public.review_assessment(c_a, 'concluir');
  -- Due diligence just done: the next reassessment restarts from today (tier rule).
  perform pg_temp.act_as('postgres');
  update public.vendors set next_review_at = null where id = v_vendor;
  perform pg_temp.act_as('admin');

  -- 4. remediation plan: one action per open finding --------------------
  for v_f in select id, control_code, title, due_date from public.findings
              where assessment_id = c_a and status not in ('encerrado', 'descartado') order by due_date, control_code loop
    insert into public.remediation_actions (finding_id, title, owner_party, due_date)
    values (v_f.id, 'Corrigir: ' || regexp_replace(v_f.title, '^[A-Z-]+[0-9]+ · ', ''), 'fornecedor', least(v_f.due_date, current_date + 45));
  end loop;

  -- 5. vendor sends the correction for "Localização dos dados" ---------
  select a.id, a.finding_id into v_action, v_finding from public.remediation_actions a
    join public.findings f on f.id = a.finding_id
   where f.assessment_id = c_a and f.control_code = 'TP-DAD-02';
  -- (since S1 the vendor sends it after login; the load writes it on the trusted path)
  perform pg_temp.act_as('postgres');
  perform private.op_set('app.portal', 'on', true);
  update public.remediation_actions
     set status = 'aguardando_validacao',
         evidence_note = 'Enviamos a lista de regiões: produção e backup em São Paulo (Brasil), suporte 24x7 no Brasil. Documento sintético.'
   where id = v_action;
  perform private.op_set('app.portal', 'off', true);
  perform pg_temp.act_as('admin');
  update public.remediation_actions
     set status = 'concluida',
         validation_checklist = '{"matches": true, "readable": true, "scope": true}',
         no_file_reason = 'A lista foi conferida com o contrato assinado, que a empresa já guarda.',
         validation_note = 'Lista de regiões confere com o contrato e com a nota externa; controle atendido.'
   where id = v_action;

  -- 6. vendor decision: score says "vetado"; analyst asks for an exception
  --    (migração 051: só o analista decide; o admin não aplica a régua de risco)
  perform pg_temp.act_as('analyst');
  v_dec := public.decide_vendor(c_a, 'condicional_a',
    'Fornecedor já opera a análise de dados de clientes e a troca leva 6 meses. Aprovação condicional com plano de remediação e prazo, enquanto a alternativa é avaliada.');
  perform pg_temp.act_as('committee');
  perform public.approve_vendor_decision(v_dec, true,
    'Comitê aprova a exceção por 6 meses, condicionada ao plano de remediação e a acompanhamento mensal dos achados altos.',
    current_date + 180);

  -- 7. a finding becomes a risk in the register, and the risk is accepted
  perform pg_temp.act_as('admin');
  select id into v_finding from public.findings where assessment_id = c_a and control_code = 'TP-CRI-02';
  v_risk := public.promote_finding(v_finding, 'seguranca', 4, 4);
  perform public.review_risk(v_risk, 3, 4, 2, 3, current_date + 150,
    'Residual considera o acesso restrito ao banco por VPN e MFA; alvo depende da criptografia em repouso prevista pelo fornecedor.');
  insert into public.risk_acceptances (risk_id, justification, valid_until, compensating_controls)
  values (v_risk,
    'Fornecedor crítico em operação; a criptografia em repouso está no plano de remediação e a troca do fornecedor levaria 6 meses.',
    current_date + 88, -- até 3 meses: folga para mês curto e para a virada do dia em UTC
    'Acesso ao banco só por VPN com MFA, revisão mensal de acessos, logs de consulta enviados ao cliente e cláusula de aviso de incidente em 24 horas no aditivo.')
  returning id into v_acc;
  perform pg_temp.act_as_user((select risk_owner_id from public.vendor_risks where id = v_risk));
  insert into public.acceptance_approvals (acceptance_id, level, decision, note)
  values (v_acc, 'owner', 'aprovado', 'Dono do negócio ciente do risco e das condições.');
  -- 103 (R10 e R11): parecer do CISO antes do comitê; o comitê registra participantes e ata.
  perform pg_temp.act_as('ciso');
  if (select needs_ciso_opinion from public.risk_acceptances where id = v_acc) then
    perform public.give_acceptance_opinion(v_acc, 'com_ressalvas',
      'Aceito só até a criptografia em repouso entrar, com acesso ao banco restrito à VPN com MFA e revisão mensal dos acessos.',
      'Confirmar com o fornecedor a data da criptografia em repouso', current_date + 30);
  end if;
  perform pg_temp.act_as('committee');
  insert into public.acceptance_approvals (acceptance_id, level, decision, note, participants, minutes_ref)
  values (v_acc, 'committee', 'aprovado', 'Comitê aprova por até 3 meses, com reavaliação no vencimento.',
          'Diretoria de Riscos, Diretoria de TI e Jurídico (fictícios)', 'Ata CR-2026-12 (fictícia)');

  -- 8. a second vendor still answering (pipeline has more than one stage)
  perform pg_temp.act_as('admin');
  select id into v_vendor from public.vendors where is_demo and name = 'Beta Folha S.A.';
  if v_vendor is not null then
    v_q := public.create_questionnaire('Due diligence LGPD - Beta Folha',
             array(select id from public.frameworks where code = 'LGPD'),
             (select coalesce(tier, 1) from public.vendors where id = v_vendor), 'api', v_vendor, null); -- 054: tier do fornecedor
    insert into public.assessments (questionnaire_id, vendor_id, contact_name, contact_email, due_date)
    values (v_q, v_vendor, 'Contato Beta (fictício)', 'seguranca.beta@example.com', current_date + 20)
    returning id into v_acc;
    perform public.send_assessment(v_acc);
  end if;
  perform pg_temp.act_as('postgres');
  raise notice 'Carga aplicada: avaliação Épsilon concluída com evidências, achados, decisão com exceção, risco e aceite com carta.';
end $$;
