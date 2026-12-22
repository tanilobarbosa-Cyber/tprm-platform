-- =====================================================================
-- Migração 075 (UX-1, decisão de Tanilo em 22/12/2026): a trilha de auditoria
-- não grava UPDATE que não mudou nada.
--
-- Antes: salvar um formulário sem alterar nenhum campo gravava uma linha em
-- audit_log em que a única diferença era updated_at (achado no teste de tela da
-- UX-0b, fornecedor Aurora Facilities). É ruído para quem audita e esconde o
-- que importa. Padrão de mercado: só se registra o campo que mudou.
--
-- Agora:
--  1) set_updated_at mantém o updated_at antigo quando nada mais mudou;
--  2) audit_row_change (versão da 072, com a chave certa por tabela) ignora UPDATE em que antes e depois são iguais, sem
--     contar updated_at. Vale para todo caminho (tela, API, SQL Editor).
-- INSERT e DELETE continuam sempre gravados. Toda mudança real continua na trilha.
-- =====================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'updated_at') = (to_jsonb(old) - 'updated_at') then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_after  jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  -- UPDATE sem mudança (fora updated_at) não vira linha na trilha (migração 075).
  if tg_op = 'UPDATE' and (v_before - 'updated_at') = (v_after - 'updated_at') then
    return null;
  end if;

  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (
    auth.uid(),
    coalesce(public.app_role(), current_user::text),
    tg_op,
    tg_table_name,
    -- Mesma chave da migração 072 (G-12) para tabelas sem coluna id.
    coalesce(v_after, v_before) ->> case tg_table_name when 'profiles' then 'user_id' when 'scorecard_models' then 'version'
                                                   when 'indicator_targets' then 'code' else 'id' end,
    v_before,
    v_after
  );
  return null;
end;
$$;
