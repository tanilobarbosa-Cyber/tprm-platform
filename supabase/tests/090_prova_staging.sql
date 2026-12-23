-- Prova da migração 090 (UX-17d, motivo da mudança de tier) no SQL Editor da homologação.
-- Esperado: 4 linhas, todas true. Só leitura, só dados sintéticos.
select 1 as linha, 'O fornecedor guarda o motivo da mudança' as item,
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'vendors' and column_name = 'change_reason') as ok
union all
select 2, 'A equipe lê o motivo',
       has_column_privilege('authenticated', 'public.vendors', 'change_reason', 'select')
union all
select 3, 'O gatilho que pede o motivo está ativo e roda depois do cálculo do tier',
       exists (select 1 from pg_trigger where tgrelid = 'public.vendors'::regclass and tgname = 'vendors_zz_tier_reason' and tgenabled <> 'D')
       and exists (select 1 from pg_trigger where tgrelid = 'public.vendors'::regclass and tgname = 'vendors_compute' and tgenabled <> 'D')
union all
select 4, 'A mudança vai para a trilha (gatilho do fornecedor ativo)',
       exists (select 1 from pg_trigger where tgrelid = 'public.vendors'::regclass and tgname = 'vendors_audit' and tgenabled <> 'D')
order by 1;
