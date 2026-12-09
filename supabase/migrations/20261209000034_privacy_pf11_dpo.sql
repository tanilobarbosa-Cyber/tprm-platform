-- =====================================================================
-- TPRM Platform - Migration 034: base do módulo de Privacidade
--
--   1. ISO/IEC 27701 passa da edição 2019 para a 2025 (decisão de
--      Tanilo em 09/12/2026). Os 11 requisitos já carregados são
--      RENOMEADOS no lugar (A.7.x -> A.1.x controlador; B.8.x -> A.2.x
--      operador), e não apagados: assim os mapeamentos de controles
--      customizados continuam valendo. A correspondência 2019 -> 2025
--      veio de fonte de terceiro, por isso o framework continua
--      "mapeamento não conferido" (mapping_verified = false).
--      Questionários já salvos guardam a foto da época e não mudam.
--   2. Papel novo "dpo" (Encarregado pelo tratamento de dados pessoais,
--      art. 41 LGPD; NIST PF 1.1 GV.RR-P2). Por enquanto só lê o
--      programa, como o dono de risco: não entra em is_staff() nem em
--      nenhuma alçada. Ele ganha escrita quando o ROPA e a triagem de
--      RIPD existirem (I2b), com RLS própria.
--
--   O NIST Privacy Framework 1.1 entra pela carga da biblioteca
--   (supabase/library/biblioteca.sql, gerada por scripts/gen_library.py),
--   não por esta migração. Rode a carga DEPOIS desta migração.
--
-- SYNTHETIC DATA ONLY. Rode uma vez no Supabase > SQL Editor, depois da
-- 033. Idempotente: pode rodar de novo sem efeito.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. ISO/IEC 27701: 2019 -> 2025, renomeando no lugar
-- ---------------------------------------------------------------------
update public.framework_requirements r
set ref = x.new_ref
from (values
  ('A.7.2.1', 'A.1.2.2'),
  ('A.7.2.6', 'A.1.2.7'),
  ('A.7.2.8', 'A.1.2.9'),
  ('A.7.3.6', 'A.1.3.7'),
  ('A.7.4.5', 'A.1.4.6'),
  ('A.7.5.1', 'A.1.5.2'),
  ('B.8.2.1', 'A.2.2.2'),
  ('B.8.2.2', 'A.2.2.3'),
  ('B.8.4.2', 'A.2.4.3'),
  ('B.8.5.1', 'A.2.5.2'),
  ('B.8.5.6', 'A.2.5.7')
) as x(old_ref, new_ref),
public.frameworks f
where f.code = 'ISO27701'
  and r.framework_id = f.id
  and r.ref = x.old_ref
  -- se a carga nova já rodou antes, o ref novo já existe: não duplica
  and not exists (
    select 1 from public.framework_requirements r2
    where r2.framework_id = f.id and r2.ref = x.new_ref
  );

-- Se a carga nova rodou antes desta migração, sobram os refs antigos.
-- Apaga só os que não têm nenhum mapeamento (nada se perde).
delete from public.framework_requirements r
using public.frameworks f
where f.code = 'ISO27701' and r.framework_id = f.id
  and r.ref in ('A.7.2.1','A.7.2.6','A.7.2.8','A.7.3.6','A.7.4.5','A.7.5.1',
                'B.8.2.1','B.8.2.2','B.8.4.2','B.8.5.1','B.8.5.6')
  and not exists (select 1 from public.control_mappings m where m.requirement_id = r.id);

update public.frameworks
set version = '2025 (A.1 controlador, A.2 operador)',
    source_url = 'https://www.iso.org/search.html?q=27701',
    mapping_verified = false
where code = 'ISO27701';

-- ---------------------------------------------------------------------
-- 2. Papel "dpo" (Encarregado)
-- ---------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo', 'visitante'));

-- Membro do programa: lê o que os membros leem, com MFA (mesma regra da 027).
create or replace function public.is_member()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.has_mfa() and public.app_role() in ('admin', 'analyst', 'risk_owner', 'ciso', 'committee', 'dpo', 'visitante');
$$;

commit;

-- Conferência: deve mostrar 11 requisitos A.1.x / A.2.x e nenhum A.7.x / B.8.x.
select r.ref, r.short_title
from public.framework_requirements r join public.frameworks f on f.id = r.framework_id
where f.code = 'ISO27701' order by r.ref;
