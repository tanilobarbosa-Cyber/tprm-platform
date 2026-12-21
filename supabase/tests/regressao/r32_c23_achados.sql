-- U14 (revisão M4): conclusão gera achado para N/A recusado, insuficiente e contradiz. Caso S10.
-- C2.3 (migração 060): achado de bloqueio nasce crítico; rebaixar ou descartar pede CISO ou comitê.
\set ON_ERROR_STOP 1
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a5 \gset
select t_fill(:'a5','sim'); select t_review(:'a5','insuficiente');
select t_as('0b'); select review_assessment(:'a5','concluir');
select t_ok((select count(*) from findings where assessment_id=:'a5') > 0, 'S10: Sim com evidência insuficiente deve gerar achado');
select t_ok((select count(*) from findings where assessment_id=:'a5' and review='insuficiente' and answer='sim')
            = (select count(*) from findings where assessment_id=:'a5'), 'S10: achado guarda resposta e parecer de origem');
select t_ok(not exists (select 1 from findings where assessment_id=:'a5' and is_blocker and severity <> 'critico'), 'C23: achado de bloqueio nasce crítico');
select t_ok(exists (select 1 from findings where assessment_id=:'a5' and is_blocker), 'C23: bloqueio aplicável fica marcado');
select t_ok((select count(*) from findings where assessment_id=:'a5' and rule_version='v2') > 0, 'C23: regra de achado v2');

-- Contradiz e N/A recusado também geram achado; comprova não
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a6 \gset
select t_fill(:'a6','sim'); select t_review(:'a6','comprova','{"TP-INC-02":"contradiz"}');
select t_as('0b'); select review_assessment(:'a6','concluir');
select t_ok((select count(*) from findings where assessment_id=:'a6') = 1, 'S10: só o controle contraditado gera achado');
select t_ok((select review from findings where assessment_id=:'a6') = 'contradiz', 'S10: contradiz fica no achado');

-- Limites pela API
set role authenticated; select t_as('0c');
select id as fb from findings where assessment_id=:'a5' and is_blocker limit 1 \gset
select id as fn from findings where assessment_id=:'a5' and not is_blocker and severity in ('alto','critico') limit 1 \gset
select t_ok(t_err(format($q$update findings set severity='alto', severity_reason='analista rebaixando bloqueio' where id=%L$q$, :'fb')), 'C23: analista não rebaixa achado de bloqueio');
select t_ok(t_err(format($q$update findings set status='descartado', closure_note='analista descartando bloqueio' where id=%L$q$, :'fb')), 'C23: analista não descarta achado de bloqueio');
select t_ok(t_err(format($q$update findings set is_blocker=false where id=%L$q$, :'fb')), 'C23: marca de bloqueio não muda pela API');
select t_ok(t_err(format($q$update findings set severity='baixo', severity_reason='dois niveis de uma vez' where id=%L$q$, :'fn')), 'C23: analista não rebaixa dois níveis');
update findings set severity='medio', severity_reason='um nivel com justificativa' where id=:'fn';
select t_ok((select severity from findings where id=:'fn') = 'medio', 'C23: analista rebaixa um nível com justificativa');
select t_ok(t_err(format($q$select decide_finding_exception(%L,'alto',false,'analista pela funcao')$q$, :'fb')), 'C23: analista não usa a função de exceção');

-- CISO e comitê
select t_as('0d','aal1');
select t_ok(t_err(format($q$select decide_finding_exception(%L,'alto',false,'ciso sem mfa rebaixando')$q$, :'fb')), 'C23: CISO sem MFA não rebaixa');
select t_as('0d');
select t_ok(t_err(format($q$select decide_finding_exception(%L,'alto',false,'curta')$q$, :'fb')), 'C23: exceção exige justificativa');
select decide_finding_exception(:'fb','alto',false,'controle compensatorio validado pelo ciso');
select t_ok((select severity from findings where id=:'fb') = 'alto', 'C23: CISO rebaixa achado de bloqueio com justificativa');
select t_as('0e');
select decide_finding_exception(:'fb',null,true,'risco aceito pelo comite em ata sintetica');
select t_ok((select status from findings where id=:'fb') = 'descartado', 'C23: comitê descarta achado de bloqueio');
select t_ok((select closed_by from findings where id=:'fb') = '00000000-0000-0000-0000-00000000000e', 'C23: quem descartou fica registrado');
select t_as('10');
select t_ok((select count(*) from findings) = 0, 'C23: dono de outra área não vê achados fora do escopo');
reset role;
select t_ok((select count(*) from audit_log where entity = 'findings' and entity_id = :'fb') >= 3, 'C23: rebaixar e descartar ficam na trilha');
