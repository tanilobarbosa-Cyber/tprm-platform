-- Usuários sintéticos e funções de apoio dos testes de regressão (etapa 1b, fatia C0.1).
-- Base: os casos da revisão independente de 19/12/2026. Só dados sintéticos (@example.com).
-- Carregado uma vez no banco modelo; cada teste roda numa cópia limpa.
\set ON_ERROR_STOP 1
reset role;
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-00000000000a','admin@example.com'),
 ('00000000-0000-0000-0000-00000000000b','analista@example.com'),
 ('00000000-0000-0000-0000-00000000000c','analista2@example.com'),
 ('00000000-0000-0000-0000-00000000000d','ciso@example.com'),
 ('00000000-0000-0000-0000-00000000000e','comite@example.com'),
 ('00000000-0000-0000-0000-00000000000f','dono@example.com'),
 ('00000000-0000-0000-0000-000000000010','dono2@example.com') on conflict do nothing;
insert into public.profiles(user_id, role, display_name) values
 ('00000000-0000-0000-0000-00000000000a','admin','Admin Sint'),
 ('00000000-0000-0000-0000-00000000000b','analyst','Analista Sint'),
 ('00000000-0000-0000-0000-00000000000c','analyst','Analista2 Sint'),
 ('00000000-0000-0000-0000-00000000000d','ciso','CISO Sint'),
 ('00000000-0000-0000-0000-00000000000e','committee','Comite Sint'),
 ('00000000-0000-0000-0000-00000000000f','risk_owner','Dono Sint'),
 ('00000000-0000-0000-0000-000000000010','risk_owner','Dono2 Sint') on conflict do nothing;
create or replace function public.t_as(u text, aal text default 'aal2') returns void language sql as $$
 select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000'||u, false),
        set_config('request.jwt.claims', json_build_object('aal',aal,'sub','00000000-0000-0000-0000-0000000000'||u)::text, false); $$;
grant execute on function public.t_as(text,text) to authenticated;

reset role;
-- create questionnaire+assessment as analyst B; returns assessment id
create or replace function public.t_mk(p_vendor text, p_tier int, p_fw text[] default array['ISO27001']) returns uuid language plpgsql as $$
declare v_v uuid; v_q uuid; v_a uuid;
begin
  perform public.t_as('0b');
  select id into v_v from public.vendors where name=p_vendor;
  v_q := public.create_questionnaire('Q '||p_vendor||' t'||coalesce(p_tier::text,'-'), (select array_agg(id) from public.frameworks where code = any(p_fw)), p_tier, null, v_v);
  insert into public.assessments(questionnaire_id, vendor_id, contact_name, contact_email, due_date)
  values (v_q, v_v, 'Contato Sint', 'c@example.com', current_date+10) returning id into v_a;
  return v_a;
end $$;
-- fill all answers (as postgres, simulating the vendor) with default + overrides json {code: answer}
create or replace function public.t_fill(p_a uuid, p_default text, p_over jsonb default '{}') returns void language plpgsql as $$
begin
  insert into public.assessment_answers(assessment_id, position, answer, evidence_note, na_justification)
  select p_a, i.position, coalesce(p_over->>i.code, p_default), 'evidencia sint', 'nao se aplica ao servico sint'
  from public.questionnaire_items i join public.assessments a on a.questionnaire_id=i.questionnaire_id where a.id=p_a;
  update public.assessments set status='em_revisao' where id=p_a;
end $$;
-- review all sim/parcial with verdict, overrides {code: verdict}
create or replace function public.t_review(p_a uuid, p_default text, p_over jsonb default '{}') returns void language plpgsql as $$
declare r record;
begin
  perform public.t_as('0b');
  for r in select x.position, i.code from public.assessment_answers x join public.assessments a on a.id=x.assessment_id
           join public.questionnaire_items i on i.questionnaire_id=a.questionnaire_id and i.position=x.position
           where x.assessment_id=p_a and x.answer in ('sim','parcial') loop
    if coalesce(p_over->>r.code, p_default) is not null then
      perform public.review_answer(p_a, r.position, coalesce(p_over->>r.code, p_default), 'parecer sintetico do teste');
    end if;
  end loop;
end $$;
create or replace function public.t_sc(p_a uuid) returns table(n_items int, final int, grade text, verdict text, blockers jsonb, conf text, pct text) language sql as $$
  select (select count(*) from public.questionnaire_items i join public.assessments a on a.questionnaire_id=i.questionnaire_id where a.id=p_a)::int,
   (s->>'final_score')::int, s->>'grade', s->>'computed_verdict', s->'blockers', s->>'confidence', s->'evidence'->>'pct'
  from (select public.scorecard_compute(p_a) s) x $$;

-- Afirmações: falham o teste (o psql para com ON_ERROR_STOP).
create or replace function public.t_ok(p boolean, msg text) returns void language plpgsql as $$
begin
  if p is not true then raise exception 'AFIRMACAO FALHOU: %', msg; end if;
end $$;
-- true se o comando for recusado (erro); roda com o papel e o JWT da sessão.
create or replace function public.t_err(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return true;
end $$;
-- mensagem do erro (null se não deu erro), para conferir qual trava recusou
create or replace function public.t_errmsg(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;
grant execute on function public.t_ok(boolean, text), public.t_err(text), public.t_errmsg(text) to authenticated;
-- Fornecedor sintético Tier 1 (dado sensível, acesso lógico, criticidade e volume altos).
create or replace function public.t_vendor_t1() returns void language plpgsql as $$
begin
  perform public.t_as('0b');
  insert into public.vendors(name, service_category, solution_type, t_data_type, t_access_level, t_business_crit, t_volume, integration_answer_analyst, privacy_role, business_owner_id, created_by)
  values ('Vend T1 Ltda','SaaS','saas','sensivel','logico','alta','alto','nao','operador','00000000-0000-0000-0000-00000000000f','00000000-0000-0000-0000-00000000000b')
  on conflict do nothing;
end $$;
-- D1 2.5 (068): simula mudança do modelo por fora do fluxo, como o dono do banco faria de propósito
-- (liga a marca à mão). Só para os testes que conferem que a mudança fica visível (hash, marca na decisão).
create or replace function public.t_model_raw(p_sql text) returns void language plpgsql as $$
begin
  perform private.op_set('app.model_change', 'teste: mudança por fora do fluxo', true);
  execute p_sql;
  perform private.op_set('app.model_change', 'off', true);
end $$;
