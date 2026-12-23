-- 091 (UX-17f2, página 19 do desenho): prévia das perguntas que entram sozinhas no questionário.
--
-- O Montar mostrava só as perguntas das normas escolhidas (preview_questionnaire). Ao salvar,
-- create_questionnaire (054) ainda junta as obrigatórias da empresa aprovadas e os controles de
-- bloqueio do tier. O total da tela ficava menor que o gravado.
-- Esta função devolve essas perguntas com a MESMA regra da 054 (mand, extra e blk), só para leitura.
-- Nada é gravado. Fornecedor que a pessoa não pode ver conta como "sem fornecedor".
begin;

create or replace function public.preview_questionnaire_extras(p_frameworks uuid[], p_tier integer default null,
  p_solution text default null, p_vendor uuid default null)
returns table (control_id uuid, code text, domain text, question text, kind text, effect text, in_frameworks boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_vendor uuid := p_vendor;
  v_data text;
  v_int  text;
  v_vt   smallint;
begin
  if not public.is_member() then
    return;
  end if;
  if v_vendor is not null and not public.can_see_vendor(v_vendor) then
    v_vendor := null;
  end if;
  select t_data_type, integration_effective, tier into v_data, v_int, v_vt from public.vendors where id = v_vendor;

  return query
  with mand as (
    select m.control_id, m.effect from public.mandatory_controls m
     where m.status = 'aprovado' and public.mandatory_applies(m, coalesce(v_vt, p_tier), p_solution, v_data, v_int)
  ), regular as (
    select q.control_id from public.preview_questionnaire(coalesce(p_frameworks, '{}'), p_tier, p_solution) q
  )
  -- obrigatórias da empresa: todas as que valem, dentro ou fora das normas escolhidas
  select c.id, c.code, c.domain, c.question, 'obrigatoria'::text, mand.effect,
         exists (select 1 from regular g where g.control_id = c.id)
    from public.controls c join mand on mand.control_id = c.id
   where c.active
  union all
  -- bloqueios do tier que ficariam de fora (mesma condição da 054)
  select c.id, c.code, c.domain, c.question, 'bloqueio'::text, null::text, false
    from public.controls c
    join public.score_blockers b on b.id = c.code and b.active
   where c.active
     and (b.tier_max is null or coalesce(v_vt, p_tier, 1) <= b.tier_max)
     and (not b.only_sensitive or v_vendor is null or v_data = 'sensivel')
     and not exists (select 1 from regular g where g.control_id = c.id)
     and not exists (select 1 from mand where mand.control_id = c.id)
   order by 5 desc, 2;
end;
$$;

revoke all on function public.preview_questionnaire_extras(uuid[], integer, text, uuid) from public, anon;
grant execute on function public.preview_questionnaire_extras(uuid[], integer, text, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
