-- =====================================================================
-- TPRM Platform - Migração 069: régua única de conceito e veredito
--
--   Etapa 2 (D1, decisão explicável), fatia 2.4b do ROADMAP (achado U9 da
--   revisão independente). Decisão de Tanilo em 21/12/2026: régua única,
--   sem faixas por tier (DP-03).
--
--   Problema: conceito (A 90, B 80, C 60, D 40) e veredito (aprovado 86,
--   condicional B 71, condicional A 51) usam faixas diferentes. Um
--   fornecedor com nota 87 sai "B" e "aprovado"; um com 79 sai "C" e
--   "condicional B". A letra contradiz a decisão.
--
--   Correção: a conferência de toda proposta de versão nova
--   (private.scorecard_model_check, 067) passa a exigir que A, B e C
--   comecem na mesma nota de aprovado, condicional B e condicional A.
--   D e E ficam dentro de vetado. A régua em si entra pelo fluxo normal:
--   o CISO propõe a M-2026-03 (A 86, B 71, C 51, D 31, E 0) e o comitê
--   aprova. Nada muda nas tabelas nem nas decisões gravadas aqui.
--
--   O veredito ainda pode ficar abaixo da letra por bloqueio, piso de
--   domínio crítico, inconclusivo ou baixa confiança; a tela e a ficha já
--   mostram o motivo.
--
--   Faixas por tier ficam de fora (DP-03): o tier já muda a profundidade
--   do questionário (054), o prazo de reavaliação (059), os pisos do Tier 1
--   (056) e os bloqueios por tier (018), como fazem as ferramentas de TPRM.
--
--   Teste: supabase/tests/regressao/r46_d1_24b_regua_unica.sql.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 068.
-- =====================================================================

begin;

create or replace function private.scorecard_model_check(p_cfg jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_sum  int;
  v_bad  text;
begin
  select sum((value ->> 'weight')::int) into v_sum from jsonb_each(p_cfg -> 'domains');
  if v_sum is distinct from 100 then
    raise exception 'Modelo do scorecard: os pesos dos domínios precisam somar 100 (soma proposta: %)', coalesce(v_sum, 0);
  end if;
  select string_agg(key, ', ' order by key) into v_bad
    from jsonb_each(p_cfg -> 'domains') where (value ->> 'critical')::boolean and (value ->> 'weight')::int = 0;
  if v_bad is not null then
    raise exception 'Modelo do scorecard: domínio crítico não pode ter peso 0 (%)', v_bad;
  end if;
  if (p_cfg -> 'grades' ->> 'E')::int <> 0 or exists (
       select 1 from (select (value #>> '{}')::int s, lead((value #>> '{}')::int) over (order by key) nxt
                        from jsonb_each(p_cfg -> 'grades')) g
        where g.nxt is not null and g.s <= g.nxt) then
    raise exception 'Modelo do scorecard: faixas de conceito fora de ordem (A > B > C > D > E, e E começa em 0)';
  end if;
  if (p_cfg -> 'verdicts' -> 'vetado' ->> 'min_score')::int <> 0 or exists (
       select 1 from (select (value ->> 'min_score')::int s, lead((value ->> 'min_score')::int) over (order by (value ->> 'rank')::int) nxt
                        from jsonb_each(p_cfg -> 'verdicts')) v
        where v.nxt is not null and v.s <= v.nxt) then
    raise exception 'Modelo do scorecard: faixas de veredito fora de ordem (aprovado > condicional B > condicional A > vetado, e vetado começa em 0)';
  end if;
  -- 069 (2.4b): régua única. A letra acompanha o veredito pela nota: A = aprovado, B = condicional B,
  -- C = condicional A. D e E ficam dentro de vetado (só a letra muda).
  if (p_cfg -> 'grades' ->> 'A')::int is distinct from (p_cfg -> 'verdicts' -> 'aprovado' ->> 'min_score')::int
     or (p_cfg -> 'grades' ->> 'B')::int is distinct from (p_cfg -> 'verdicts' -> 'condicional_b' ->> 'min_score')::int
     or (p_cfg -> 'grades' ->> 'C')::int is distinct from (p_cfg -> 'verdicts' -> 'condicional_a' ->> 'min_score')::int then
    raise exception 'Modelo do scorecard: régua única, a nota mínima do conceito A precisa ser a do aprovado, a do B a do condicional B e a do C a do condicional A (hoje A %, B %, C % x aprovado %, condicional B %, condicional A %)',
      p_cfg -> 'grades' ->> 'A', p_cfg -> 'grades' ->> 'B', p_cfg -> 'grades' ->> 'C',
      p_cfg -> 'verdicts' -> 'aprovado' ->> 'min_score', p_cfg -> 'verdicts' -> 'condicional_b' ->> 'min_score',
      p_cfg -> 'verdicts' -> 'condicional_a' ->> 'min_score';
  end if;
end;
$$;
revoke all on function private.scorecard_model_check(jsonb) from public, anon, authenticated;

commit;
