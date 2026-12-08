-- Manual test for migration 018 (questionnaire scorecard + decision). Run on a THROWAWAY database
-- 030: vendor inserted with the integration answer (no open question at "concluir").
-- (local Postgres with an auth shim) after 017, never on production. Self-contained. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000018a1'),('00000000-0000-0000-0000-0000000018d1'),('00000000-0000-0000-0000-0000000018c1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-0000000018a1','analyst','Analista 018'),('00000000-0000-0000-0000-0000000018d1','admin','Admin 018'),
 ('00000000-0000-0000-0000-0000000018c1','ciso','CISO 018') on conflict do nothing;
-- Tier 1 vendor with sensitive data
insert into public.vendors (id, name, service_category, t_data_type, t_access_level, t_business_crit, t_volume, is_demo, domain, integration_answer_analyst)
 values ('18181818-0000-4000-8000-000000000001','Fornecedor Scorecard Sintético','SaaS','sensivel','logico','alta','alto', true, 'exemplo-scorecard.com.br', 'sim');
select name, tier, t_data_type from public.vendors where id='18181818-0000-4000-8000-000000000001';
insert into public.frameworks (id, code, name, kind) values ('18181818-0000-4000-8000-0000000000f1','TST18','Framework de teste 018','boa_pratica');
insert into public.framework_requirements (id, framework_id, ref, short_title) values
 ('18181818-0000-4000-8000-0000000000e1','18181818-0000-4000-8000-0000000000f1','R1','Acesso'),
 ('18181818-0000-4000-8000-0000000000e2','18181818-0000-4000-8000-0000000000f1','R2','Privacidade'),
 ('18181818-0000-4000-8000-0000000000e3','18181818-0000-4000-8000-0000000000f1','R3','Não coberto');
insert into public.questionnaires (id, name, vendor_id, tier, framework_ids) values
 ('18181818-0000-4000-8000-0000000000a1','Q 018','18181818-0000-4000-8000-000000000001',1, array['18181818-0000-4000-8000-0000000000f1'::uuid]);
insert into public.questionnaire_items values
 ('18181818-0000-4000-8000-0000000000a1',1,null,'TP-AC-01','acesso','MFA para admins','Exige MFA?',null,5,'{}','{18181818-0000-4000-8000-0000000000e1}'),
 ('18181818-0000-4000-8000-0000000000a1',2,null,'TP-CRI-02','criptografia','Criptografia em repouso','Criptografa?',null,4,'{}','{}'),
 ('18181818-0000-4000-8000-0000000000a1',3,null,'TP-INC-02','incidentes','Aviso de incidente','Avisa?',null,5,'{}','{}'),
 ('18181818-0000-4000-8000-0000000000a1',4,null,'TP-PRI-01','privacidade','Base legal','Base legal?',null,3,'{}','{18181818-0000-4000-8000-0000000000e2}'),
 ('18181818-0000-4000-8000-0000000000a1',5,null,'TP-GOV-01','governanca','Política','Política?',null,2,'{}','{}'),
 ('18181818-0000-4000-8000-0000000000a1',6,null,'TP-CRI-01','criptografia','Criptografia em trânsito','TLS?',null,3,'{}','{}');
-- previous cycle: all "sim", concluded 90 days ago
insert into public.assessments (id, questionnaire_id, vendor_id, contact_name, contact_email, due_date, status, closed_at, is_demo) values
 ('18181818-0000-4000-8000-0000000000b0','18181818-0000-4000-8000-0000000000a1','18181818-0000-4000-8000-000000000001','Contato','c@example.com', current_date+10,'concluido', now() - interval '90 days', true),
 ('18181818-0000-4000-8000-0000000000b1','18181818-0000-4000-8000-0000000000a1','18181818-0000-4000-8000-000000000001','Contato','c@example.com', current_date+10,'em_revisao', null, true);
insert into public.assessment_answers (assessment_id, position, answer) select '18181818-0000-4000-8000-0000000000b0', g, 'sim' from generate_series(1,6) g;
insert into public.assessment_answers (assessment_id, position, answer, evidence_note, na_justification) values
 ('18181818-0000-4000-8000-0000000000b1',1,'sim','Print sintético do MFA',null),
 ('18181818-0000-4000-8000-0000000000b1',2,'sim','Config sintética',null),
 ('18181818-0000-4000-8000-0000000000b1',3,'parcial','Minuta sintética',null),
 ('18181818-0000-4000-8000-0000000000b1',4,'nao',null,null),
 ('18181818-0000-4000-8000-0000000000b1',5,'na',null,'Não se aplica ao serviço sintético'),
 ('18181818-0000-4000-8000-0000000000b1',6,'sim','Relatório TLS sintético',null);
-- external scan with weak TLS (divergence on TP-CRI-01)
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000018a1',false), set_config('request.jwt.claims','{"aal":"aal2"}',false);
set role authenticated;
select public.record_external_scan('18181818-0000-4000-8000-000000000001','exemplo-scorecard.com.br','{"tls":{"reachable":false},"http":{"https_ok":false}}') is not null as scan;

\echo '=== 1. Evidence review: errors (nao, no note on insuficiente, bad verdict), then ok'
select public.review_answer('18181818-0000-4000-8000-0000000000b1',4,'comprova',null);
select public.review_answer('18181818-0000-4000-8000-0000000000b1',3,'insuficiente','curto');
select public.review_answer('18181818-0000-4000-8000-0000000000b1',3,'talvez',null);
select public.review_answer('18181818-0000-4000-8000-0000000000b1',1,'comprova',null);
select public.review_answer('18181818-0000-4000-8000-0000000000b1',2,'so_declara',null);
select public.review_answer('18181818-0000-4000-8000-0000000000b1',3,'insuficiente','Minuta sem prazo de aviso definido');
\echo 'without MFA (error)'
select set_config('request.jwt.claims','{"aal":"aal1"}',false);
select public.review_answer('18181818-0000-4000-8000-0000000000b1',6,'comprova',null);
select public.vendor_scorecard('18181818-0000-4000-8000-0000000000b1') is null as sem_mfa;
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
\echo 'direct write on reviews (error)'
insert into public.answer_reviews (assessment_id, position, verdict) values ('18181818-0000-4000-8000-0000000000b1',6,'comprova');

\echo '=== 2. Scorecard. Expected: acesso 100(w12), criptografia (100*4+100*3)/7=100 (w7), incidentes 50 (w12), privacidade 0 (w12), governanca N/A'
\echo '    final round((1200+700+600+0)/43)=58 D; security round(2500/31)=81; privacy 0; verdict condicional_a; evidence 1/4=25% -> baixa; divergence TP-CRI-01'
select s->>'final_score' final, s->>'security_score' sec, s->>'privacy_score' priv, s->>'grade' grade, s->>'computed_verdict' verdict,
       s->'evidence'->>'pct' ev_pct, s->>'confidence' conf, jsonb_array_length(s->'blockers') blockers,
       s->'previous'->>'final_score' prev, s->'external'->>'score' ext, s->'divergences'->0->>'code' div
from (select public.vendor_scorecard('18181818-0000-4000-8000-0000000000b1') s) x;
select g->>'code' code, g->>'score' score from (select public.vendor_scorecard('18181818-0000-4000-8000-0000000000b1') s) x, jsonb_array_elements(s->'gaps') g;
select c->>'code' fw, c->>'total' total, c->>'covered' covered, c->>'met' met from (select public.vendor_scorecard('18181818-0000-4000-8000-0000000000b1') s) x, jsonb_array_elements(s->'coverage') c;
\echo 'expected coverage: total 3, covered 2, met 1'

\echo '=== 3. Evidence contradicts encryption at rest -> blocker TP-CRI-02 (sensitive data) -> vetado'
select public.review_answer('18181818-0000-4000-8000-0000000000b1',2,'contradiz','Configuração mostra disco sem criptografia');
select s->>'final_score' final, s->>'computed_verdict' verdict, s->'blockers'->0->>'code' blocker
from (select public.vendor_scorecard('18181818-0000-4000-8000-0000000000b1') s) x;
\echo 'expected: final round((1200+ (0*4+100*3)/7*7 + 600)/43)=round(2100/43)=49, vetado, TP-CRI-02'

\echo '=== 4. Decision before conclusion (error); conclude; review after conclusion (error)'
select public.decide_vendor('18181818-0000-4000-8000-0000000000b1','vetado','Decisão antes de concluir');
select public.review_assessment('18181818-0000-4000-8000-0000000000b1','concluir');
select public.review_answer('18181818-0000-4000-8000-0000000000b1',6,'comprova',null);

\echo '=== 5. Previous cycle: stricter verdict than computed (aprovado) -> no exception, vigente'
select public.decide_vendor('18181818-0000-4000-8000-0000000000b0','condicional_b','Ciclo anterior aprovado com ressalva sintética') is not null as ok;
select computed_verdict, verdict, is_exception, status from public.vendor_decisions;

\echo '=== 6. Current: lenient verdict (condicional_a vs vetado) -> exception; plan required first (error)'
select public.decide_vendor('18181818-0000-4000-8000-0000000000b1','condicional_a','Exceção sintética com plano de remediação');
reset role;
insert into public.remediation_actions (vendor_id, finding_id, title, due_date, owner_party)
 select vendor_id, id, 'Ação sintética para '||coalesce(control_code,'achado'), current_date + 30, 'fornecedor' from public.findings where assessment_id='18181818-0000-4000-8000-0000000000b1';
select count(*) as achados_com_acao from public.findings where assessment_id='18181818-0000-4000-8000-0000000000b1';
set role authenticated;
select public.decide_vendor('18181818-0000-4000-8000-0000000000b1','condicional_a','curta');
select public.decide_vendor('18181818-0000-4000-8000-0000000000b1','condicional_a','Exceção sintética com plano de remediação') as dec \gset
select computed_verdict, verdict, is_exception, status, final_score, grade from public.vendor_decisions where id = :'dec';
\echo 'second decision on same assessment (error)'
select public.decide_vendor('18181818-0000-4000-8000-0000000000b1','vetado','Segunda decisão sintética');
\echo 'analyst cannot approve (error); direct write (error)'
select public.approve_vendor_decision(:'dec', true, 'Aprovo a exceção sintética');
update public.vendor_decisions set status='vigente';
insert into public.vendor_decisions (vendor_id, assessment_id, snapshot, computed_verdict, verdict, justification, status, decided_by)
 values ('18181818-0000-4000-8000-000000000001','18181818-0000-4000-8000-0000000000b1','{}','vetado','aprovado','Inserção direta','vigente','00000000-0000-0000-0000-0000000018a1');

\echo '=== 7. Admin changes weights -> live score changes, snapshot frozen'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000018d1',false);
update public.score_domains set weight = 40 where id = 'privacidade';
select (select final_score from public.vendor_decisions where id = :'dec') as snapshot, public.vendor_scorecard('18181818-0000-4000-8000-0000000000b1')->>'final_score' as agora;
\echo 'bands out of order (error)'
update public.score_grades set min_score = 95 where id = 'B';
\echo 'analyst cannot edit config (0 rows)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000018a1',false);
update public.score_grades set min_score = 85 where id = 'A';
select min_score from public.score_grades where id='A';

\echo '=== 8. CISO approves exception (note required); previous decision substituted'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000018c1',false);
select public.approve_vendor_decision(:'dec', true, 'ok');
select public.approve_vendor_decision(:'dec', true, 'Exceção aceita até o plano ser concluído (sintético)');
select assessment_id = '18181818-0000-4000-8000-0000000000b1' as atual, status, approved_by is not null as aprovado from public.vendor_decisions order by decided_at;

\echo '=== 9. Audit trail'
reset role;
select entity, action, count(*) from public.audit_log where entity in ('answer_reviews','vendor_decisions','score_domains','score_grades') group by 1,2 order by 1,2;

\echo '=== 10. Vendor changes a reviewed answer -> review dropped'
reset role;
select count(*) as antes from public.answer_reviews where assessment_id='18181818-0000-4000-8000-0000000000b1' and position=1;
update public.assessment_answers set answer='parcial' where assessment_id='18181818-0000-4000-8000-0000000000b1' and position=1;
select count(*) as depois from public.answer_reviews where assessment_id='18181818-0000-4000-8000-0000000000b1' and position=1;
