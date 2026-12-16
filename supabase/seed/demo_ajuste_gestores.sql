-- =====================================================================
-- TPRM Platform - DEMO: ajuste de gestores e donos (passo 6 do I2b).
-- SÓ DADOS FICTÍCIOS. Para uma base de demo JÁ carregada; numa base nova,
-- demo_roles.sql + demo_areas.sql já chegam no mesmo resultado.
--
-- Antes (achado no teste da 042): o Gerente de Compras geria 5 áreas
-- (Compras, Facilities, Financeiro, Jurídico e Operações), TI não tinha
-- gestor e um fornecedor Tier 1 crítico da TI (Xi Data Center) estava
-- "Sem dono". Com a 042, quem gere a área vê os fornecedores, o ROPA e as
-- triagens dela: concentrar áreas num gestor amplia demais o que ele vê,
-- e área sem gestor deixa o fornecedor sem responsável de negócio.
--
-- Depois: no máximo 2 áreas por gestor e nenhuma área sem gestor.
--   Gerente de RH        -> RH, Marketing (continua mostrando a 042)
--   Gerente de Compras   -> Compras, Facilities
--   Gerente de TI        -> TI, Operações   (novo)
--   Gerente Financeiro   -> Financeiro      (novo)
--   Coordenador Jurídico -> Jurídico       (novo)
--
-- O que o script faz, tudo com motivo gravado (fica na trilha):
--   1. troca o gestor das áreas que mudam;
--   2. lota cada gestor novo na área principal dele;
--   3. fornecedor de demo cujo dono era o gestor antigo da área passa para
--      o gestor novo; fornecedor de demo sem dono recebe o gestor da área;
--   4. risco de demo "aberto" ou "em_tratamento" segue o dono do fornecedor.
--      Risco "aceito" ou "encerrado" e risco com aceite pendente NÃO mudam:
--      quem assinou continua registrado como estava.
--
-- Pré-requisitos: migrações 034 a 048 aplicadas; usuários fictícios
-- dono.ti, dono.financeiro e dono.juridico (@example.com) criados no Auth e
-- demo_roles.sql rodado (cria os perfis). Se faltar algum, o script para
-- sem gravar nada.
--
-- Rode no Supabase > SQL Editor do projeto da DEMO. Idempotente.
-- =====================================================================

begin;

create temporary table tmp_novo_gestor (area text primary key, email text not null, lotar boolean not null)
  on commit drop;
insert into tmp_novo_gestor values
  ('RH',         'dono.rh@example.com',          true),
  ('Marketing',  'dono.rh@example.com',          false),
  ('Compras',    'dono.compras@example.com',     true),
  ('Facilities', 'dono.compras@example.com',     false),
  ('TI',         'dono.ti@example.com',          true),
  ('Operações',  'dono.ti@example.com',          false),
  ('Financeiro', 'dono.financeiro@example.com',  true),
  ('Jurídico',   'dono.juridico@example.com',    true);

-- 0. Pré-requisitos: todo gestor existe, está ativo e é dono de risco.
do $$
declare
  v_faltando text;
begin
  select string_agg(distinct t.email, ', ') into v_faltando
    from tmp_novo_gestor t
    left join auth.users u on lower(u.email) = t.email
    left join public.profiles p on p.user_id = u.id and p.role = 'risk_owner' and p.is_active
   where p.user_id is null;
  if v_faltando is not null then
    raise exception 'Crie o usuário no Auth e rode demo_roles.sql antes: %', v_faltando;
  end if;
  if not exists (select 1 from pg_proc where proname = 'set_area_manager') then
    raise exception 'Migração 042 não aplicada nesta base';
  end if;
end $$;

-- Mapa: área, gestor antigo, gestor novo.
create temporary table tmp_troca on commit drop as
select a.id as area_id, a.name as area, a.manager_id as antigo, u.id as novo, t.lotar
  from tmp_novo_gestor t
  join public.business_areas a on a.name = t.area
  join auth.users u on lower(u.email) = t.email;

-- 1. Gestor da área (o gatilho da 042 grava a data; o motivo vai junto).
update public.business_areas a
   set manager_id = x.novo,
       manager_change_reason = 'Demo: redistribuição de gestores, no máximo 2 áreas por gestor (passo 6 do I2b, dado fictício)'
  from tmp_troca x
 where a.id = x.area_id and a.manager_id is distinct from x.novo;

-- 2. Lotação do gestor na área principal.
update public.profiles p
   set area_id = x.area_id
  from tmp_troca x
 where x.lotar and p.user_id = x.novo and p.area_id is distinct from x.area_id;

-- 3. Dono do negócio dos fornecedores de demo.
-- Sem dono: mesmo caminho da 046 (gestor assume e fica "dono transferido: confirme").
update public.vendors v
   set business_owner_id = x.novo,
       owner_change_reason = case when v.business_owner_id is null
         then 'Sem dono: assumido pelo gestor da área (confirme ou troque)'
         else 'Demo: dono acompanha o novo gestor da área (passo 6 do I2b, dado fictício)' end,
       owner_transferred_at = case when v.business_owner_id is null then now() else v.owner_transferred_at end
  from tmp_troca x
 where v.is_demo and v.area_id = x.area_id
   and v.business_owner_id is distinct from x.novo
   and (v.business_owner_id is null or v.business_owner_id = x.antigo);

-- 4. Risco aberto ou em tratamento segue o dono do fornecedor (sem aceite pendente).
update public.vendor_risks r
   set risk_owner_id = v.business_owner_id,
       owner_change_reason = 'Demo: risco acompanha o dono do fornecedor (passo 6 do I2b, dado fictício)'
  from public.vendors v
 where v.id = r.vendor_id and v.is_demo
   and r.status in ('aberto', 'em_tratamento')
   and v.business_owner_id is not null
   and r.risk_owner_id is distinct from v.business_owner_id
   and not exists (select 1 from public.risk_acceptances ra where ra.risk_id = r.id and ra.status = 'pendente');

commit;

-- Conferência (o SQL Editor mostra só o último resultado, por isso uma consulta só):
-- cada área com gestor e no máximo 2 áreas por gestor; depois, fornecedor de demo sem dono
-- (esperado: nenhuma linha "SEM DONO").
select 'área' as tipo, a.name as nome, coalesce(p.display_name, '(SEM GESTOR)') as responsavel,
       (count(*) over (partition by a.manager_id))::text as detalhe
  from public.business_areas a
  left join public.profiles p on p.user_id = a.manager_id
union all
select 'SEM DONO', v.name, coalesce(a.name, '(sem área)'), 'Tier ' || coalesce(v.tier::text, '?')
  from public.vendors v left join public.business_areas a on a.id = v.area_id
 where v.is_demo and v.status <> 'encerrado' and v.business_owner_id is null
 order by 1, 3, 2;
