-- D1 2.3 (migração 066): ficha da decisão lida da foto, com nomes congelados, aviso de modelo alterado e prévia separada.
\set ON_ERROR_STOP 1
reset role;
select t_vendor_t1();
select t_mk('Vend T1 Ltda',1,array['ISO27001','LGPD']) as a \gset
select t_fill(:'a','sim','{"TP-INC-02":"nao"}'); select t_review(:'a','comprova');
select t_as('0b'); select review_assessment(:'a','concluir');
set role authenticated;
select t_as('0b');
-- Exceção (decide acima do calculado, que é vetado pelo bloqueio TP-INC-02) para passar pela aprovação.
select decide_vendor(:'a','aprovado','excecao de teste sintetico da ficha') as d \gset
select t_as('0d'); select approve_vendor_decision(:'d', true, 'aprovado pelo ciso sintetico', current_date+180);
reset role;
select t_ok((select decided_by_name = 'Analista Sint' and decided_by_role = 'analyst' from vendor_decisions where id = :'d'),
            'D1 2.3: decisão congela nome e papel de quem decidiu');
select t_ok((select approved_by_name = 'CISO Sint' and approved_role = 'ciso' from vendor_decisions where id = :'d'),
            'D1 2.3: aprovação congela nome e papel de quem aprovou');
select t_ok((select jsonb_array_length(snapshot -> 'findings_open') >= 1 and snapshot -> 'decided_by' ->> 'name' = 'Analista Sint' from vendor_decisions where id = :'d'),
            'D1 2.3: a foto traz achados abertos e quem decidiu');

-- Trocar o nome depois não muda a ficha.
update profiles set display_name = 'Analista Renomeada' where user_id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
select t_as('0b');
select decision_sheet(:'d') as s \gset
select t_ok((:'s'::jsonb -> 'decided_by' ->> 'name') = 'Analista Sint' and (:'s'::jsonb -> 'decided_by' ->> 'frozen')::boolean,
            'D1 2.3: ficha mostra o nome da hora da decisão, não o de hoje');
select t_ok((:'s'::jsonb -> 'approved_by' ->> 'role') = 'ciso', 'D1 2.3: ficha mostra o papel de quem aprovou');
select t_ok(not (:'s'::jsonb ->> 'model_changed')::boolean, 'D1 2.3: modelo igual, sem aviso');
select t_ok((:'s'::jsonb -> 'snapshot' ->> 'final_score') = (:'s'::jsonb -> 'decision' ->> 'final_score'), 'D1 2.3: ficha traz a foto');
select t_ok((:'s'::jsonb -> 'preview') ? 'computed_verdict', 'D1 2.3: ficha traz o cálculo de hoje à parte (prévia)');
select t_as('10');
select t_ok(decision_sheet(:'d') is null, 'D1 2.3: fora do escopo a ficha não aparece');
select t_as('0b', 'aal1');
select t_ok(t_err(format('select decision_sheet(%L)', :'d')), 'D1 2.3: analista sem MFA não lê a ficha');
reset role;
select t_ok(t_err(format('update vendor_decisions set decided_by_name = %L where id = %L', 'forjado', :'d')), 'D1 2.3: nem o dono do banco troca o nome gravado');
set role authenticated;
select t_as('0b');
select t_ok(t_err(format('update vendor_decisions set approved_by_name = %L where id = %L', 'forjado', :'d')), 'D1 2.3: API não grava o nome do aprovador');
reset role;

-- Mudar um peso depois de decidir: a ficha não muda e avisa.
select t_model_raw($q$update score_domains set weight = weight + 1 where id = 'governanca'$q$);
select t_model_raw($q$update score_domains set weight = weight - 1 where id = 'pessoas'$q$);
set role authenticated;
select t_as('0b');
select decision_sheet(:'d') as s2 \gset
select t_ok((:'s2'::jsonb ->> 'model_changed')::boolean, 'D1 2.3: modelo mexido depois da decisão gera aviso');
select t_ok((:'s2'::jsonb -> 'snapshot') = (:'s'::jsonb -> 'snapshot'), 'D1 2.3: mudar um peso depois não muda a foto da ficha');
reset role;
