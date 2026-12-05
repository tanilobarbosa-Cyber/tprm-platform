-- =====================================================================
-- TPRM Platform - Migration 005 (I2): multi-framework control library
-- and questionnaire builder
--
--   * frameworks -> framework_requirements (ID + short title in OUR words)
--   * controls (our own text) <-> requirements (crosswalk, N:N)
--   * one answer to a control counts for every mapped framework
--   * questionnaire = snapshot of controls for chosen frameworks + tier +
--     solution type, never duplicated; coverage per framework in SQL
--
-- COPYRIGHT: never store text from ISO, AICPA (SOC 2) or other protected
-- standards. Only reference IDs and short titles written by us.
--
-- Run once in Supabase > SQL Editor, after 004. Then run
-- supabase/library/biblioteca_v1.sql to load the library.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Library tables
-- ---------------------------------------------------------------------
create table public.frameworks (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique check (code ~ '^[A-Z0-9]{2,20}$'),
  name          text not null check (char_length(name) between 2 and 120),
  version       text check (char_length(version) <= 40),
  kind          text not null check (kind in ('norma', 'regulacao', 'boa_pratica')),
  jurisdiction  text check (char_length(jurisdiction) <= 60),
  sector        text check (char_length(sector) <= 60),
  licensed      boolean not null default false,  -- protected text: IDs only
  source_url    text check (source_url ~ '^https://'),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.framework_requirements (
  id            uuid primary key default gen_random_uuid(),
  framework_id  uuid not null references public.frameworks (id) on delete cascade,
  ref           text not null check (char_length(ref) between 1 and 40),
  short_title   text not null check (char_length(short_title) between 2 and 120),
  unique (framework_id, ref)
);

create table public.controls (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code ~ '^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2,3}$'),
  domain          text not null check (domain in ('governanca', 'pessoas', 'acesso', 'dados', 'criptografia', 'operacao',
                    'vulnerabilidades', 'desenvolvimento', 'incidentes', 'continuidade', 'terceiros', 'privacidade', 'saida', 'ia')),
  title           text not null check (char_length(title) between 3 and 120),
  question        text not null check (char_length(question) between 10 and 500),
  evidence_hint   text check (char_length(evidence_hint) <= 300),
  weight          smallint not null default 3 check (weight between 1 and 5),
  depth           text not null default 'essencial' check (depth in ('essencial', 'padrao', 'aprofundado')),
  solution_types  text[] check (solution_types <@ array['saas','api','conector','addon','arquivo','on_premise','servico','ia']),
  origin          text not null default 'customizado' check (origin in ('biblioteca', 'customizado')),
  active          boolean not null default true,
  created_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create trigger controls_set_updated_at
  before update on public.controls
  for each row execute function public.set_updated_at();

create table public.control_mappings (
  control_id      uuid not null references public.controls (id) on delete cascade,
  requirement_id  uuid not null references public.framework_requirements (id) on delete cascade,
  primary key (control_id, requirement_id)
);

create index control_mappings_req_idx on public.control_mappings (requirement_id);

create table public.question_profiles (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique check (code ~ '^[a-z_]{2,30}$'),
  name         text not null check (char_length(name) between 2 and 80),
  description  text check (char_length(description) <= 300)
);

create table public.question_profile_frameworks (
  profile_id    uuid not null references public.question_profiles (id) on delete cascade,
  framework_id  uuid not null references public.frameworks (id) on delete cascade,
  primary key (profile_id, framework_id)
);

-- Library controls are shared content: from the app, only "active" and
-- "weight" can change. Custom controls are fully editable by admin.
create or replace function public.controls_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new; -- SQL Editor / library load
  end if;
  if tg_op = 'INSERT' then
    new.origin := 'customizado';
    new.created_by := auth.uid();
    return new;
  end if;
  if old.origin = 'biblioteca' and (
       new.code <> old.code or new.domain <> old.domain or new.title <> old.title or new.question <> old.question
       or new.evidence_hint is distinct from old.evidence_hint or new.depth <> old.depth
       or new.solution_types is distinct from old.solution_types or new.origin <> old.origin) then
    raise exception 'Controle da biblioteca: só peso e ativo podem mudar. Crie um controle próprio para outro texto';
  end if;
  new.origin := old.origin;
  new.created_by := old.created_by;
  return new;
end;
$$;

create trigger controls_guard
  before insert or update on public.controls
  for each row execute function public.controls_guard();

create trigger controls_audit
  after insert or update or delete on public.controls
  for each row execute function public.audit_row_change();
create trigger control_mappings_audit
  after insert or update or delete on public.control_mappings
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------
-- 2. Questionnaires: an immutable snapshot of the selected controls
-- ---------------------------------------------------------------------
create table public.questionnaires (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(name) between 3 and 150),
  vendor_id      uuid references public.vendors (id) on delete cascade,
  tier           smallint check (tier in (1, 2, 3)),
  solution_type  text,
  framework_ids  uuid[] not null check (cardinality(framework_ids) between 1 and 20),
  profile_id     uuid references public.question_profiles (id) on delete set null,
  is_demo        boolean not null default false,
  created_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at     timestamptz not null default now()
);

create table public.questionnaire_items (
  questionnaire_id  uuid not null references public.questionnaires (id) on delete cascade,
  position          smallint not null,
  control_id        uuid references public.controls (id) on delete set null,
  code              text not null,
  domain            text not null,
  title             text not null,
  question          text not null,
  evidence_hint     text,
  weight            smallint not null,
  refs              text[] not null,   -- e.g. {"ISO27001 A.5.19","LGPD Art. 39"}
  requirement_ids   uuid[] not null,   -- for coverage, frozen at creation
  primary key (questionnaire_id, position)
);

create trigger questionnaires_audit
  after insert or update or delete on public.questionnaires
  for each row execute function public.audit_row_change();

-- Which controls apply: depth by tier (tier 3 = essencial only, tier 2 =
-- + padrão, tier 1 or unknown = all) and solution type.
create or replace function public.preview_questionnaire(p_frameworks uuid[], p_tier int default null, p_solution text default null)
returns table (control_id uuid, code text, domain text, title text, question text, evidence_hint text,
               weight smallint, depth text, refs text[], requirement_ids uuid[])
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.code, c.domain, c.title, c.question, c.evidence_hint, c.weight, c.depth,
         array_agg(f.code || ' ' || r.ref order by f.code, r.ref),
         array_agg(r.id order by f.code, r.ref)
  from public.controls c
  join public.control_mappings m on m.control_id = c.id
  join public.framework_requirements r on r.id = m.requirement_id
  join public.frameworks f on f.id = r.framework_id
  where public.is_member()
    and c.active and f.active
    and f.id = any (p_frameworks)
    and (p_tier is null or p_tier = 1
         or (p_tier = 2 and c.depth in ('essencial', 'padrao'))
         or (p_tier = 3 and c.depth = 'essencial'))
    and (p_solution is null or c.solution_types is null or p_solution = any (c.solution_types))
  group by c.id
  order by array_position(array['governanca','pessoas','acesso','dados','criptografia','operacao','vulnerabilidades',
             'desenvolvimento','incidentes','continuidade','terceiros','privacidade','saida','ia'], c.domain), c.code;
$$;

-- Coverage of each selected framework by a set of requirement ids.
create or replace function public.coverage_of(p_frameworks uuid[], p_requirements uuid[])
returns table (framework_id uuid, code text, name text, total int, covered int)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.code, f.name, count(r.id)::int, count(r.id) filter (where r.id = any (p_requirements))::int
  from public.frameworks f
  join public.framework_requirements r on r.framework_id = f.id
  where public.is_member() and f.id = any (p_frameworks)
  group by f.id
  order by f.code;
$$;

create or replace function public.preview_coverage(p_frameworks uuid[], p_tier int default null, p_solution text default null)
returns table (framework_id uuid, code text, name text, total int, covered int)
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.coverage_of(
    p_frameworks,
    coalesce((select array_agg(distinct x) from public.preview_questionnaire(p_frameworks, p_tier, p_solution) q,
              unnest(q.requirement_ids) x), '{}'));
$$;

create or replace function public.questionnaire_coverage(p_questionnaire uuid)
returns table (framework_id uuid, code text, name text, total int, covered int)
language sql
stable
security definer
set search_path = ''
as $$
  select c.* from public.questionnaires q,
    lateral public.coverage_of(
      q.framework_ids,
      coalesce((select array_agg(distinct x) from public.questionnaire_items i, unnest(i.requirement_ids) x
                where i.questionnaire_id = q.id), '{}')) c
  where q.id = p_questionnaire and public.is_member();
$$;

-- Staff: build and freeze a questionnaire in one audited step.
create or replace function public.create_questionnaire(p_name text, p_frameworks uuid[], p_tier int default null,
                                                       p_solution text default null, p_vendor uuid default null,
                                                       p_profile uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_n int;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin pode montar questionário';
  end if;
  if p_frameworks is null or cardinality(p_frameworks) = 0 then
    raise exception 'Escolha pelo menos um framework';
  end if;

  insert into public.questionnaires (name, vendor_id, tier, solution_type, framework_ids, profile_id, is_demo, created_by)
  values (p_name, p_vendor, p_tier, p_solution, p_frameworks, p_profile,
          coalesce((select is_demo from public.vendors where id = p_vendor), false), auth.uid())
  returning id into v_id;

  insert into public.questionnaire_items (questionnaire_id, position, control_id, code, domain, title, question,
                                          evidence_hint, weight, refs, requirement_ids)
  select v_id, q.n::smallint, q.control_id, q.code, q.domain, q.title, q.question,
         q.evidence_hint, q.weight, q.refs, q.requirement_ids
  from public.preview_questionnaire(p_frameworks, p_tier, p_solution)
       with ordinality as q(control_id, code, domain, title, question, evidence_hint, weight, depth, refs, requirement_ids, n);
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'Nenhum controle se aplica a essa combinação';
  end if;
  return v_id;
end;
$$;

revoke all on function public.preview_questionnaire(uuid[], int, text) from public, anon;
revoke all on function public.coverage_of(uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.preview_coverage(uuid[], int, text) from public, anon;
revoke all on function public.questionnaire_coverage(uuid) from public, anon;
revoke all on function public.create_questionnaire(text, uuid[], int, text, uuid, uuid) from public, anon;
grant execute on function public.preview_questionnaire(uuid[], int, text) to authenticated;
grant execute on function public.preview_coverage(uuid[], int, text) to authenticated;
grant execute on function public.questionnaire_coverage(uuid) to authenticated;
grant execute on function public.create_questionnaire(text, uuid[], int, text, uuid, uuid) to authenticated;

-- Demo purge also removes demo questionnaires.
create or replace function public.purge_demo_data()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'Somente admin com MFA pode limpar os dados de demonstração';
  end if;
  perform set_config('app.demo_purge', 'on', true);
  delete from public.questionnaires where is_demo;
  delete from public.vendors where is_demo;
  get diagnostics v_count = row_count;
  delete from public.vendor_requests where is_demo;
  perform set_config('app.demo_purge', 'off', true);
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. RLS and grants
-- ---------------------------------------------------------------------
alter table public.frameworks                  enable row level security;
alter table public.framework_requirements      enable row level security;
alter table public.controls                    enable row level security;
alter table public.control_mappings            enable row level security;
alter table public.question_profiles           enable row level security;
alter table public.question_profile_frameworks enable row level security;
alter table public.questionnaires              enable row level security;
alter table public.questionnaire_items         enable row level security;
alter table public.frameworks                  force row level security;
alter table public.framework_requirements      force row level security;
alter table public.controls                    force row level security;
alter table public.control_mappings            force row level security;
alter table public.question_profiles           force row level security;
alter table public.question_profile_frameworks force row level security;
alter table public.questionnaires              force row level security;
alter table public.questionnaire_items         force row level security;

create policy frameworks_select on public.frameworks for select to authenticated using ((select public.is_member()));
create policy requirements_select on public.framework_requirements for select to authenticated using ((select public.is_member()));
create policy controls_select on public.controls for select to authenticated using ((select public.is_member()));
create policy mappings_select on public.control_mappings for select to authenticated using ((select public.is_member()));
create policy profiles_q_select on public.question_profiles for select to authenticated using ((select public.is_member()));
create policy profile_fw_select on public.question_profile_frameworks for select to authenticated using ((select public.is_member()));
create policy questionnaires_select on public.questionnaires for select to authenticated using ((select public.is_member()));
create policy q_items_select on public.questionnaire_items for select to authenticated using ((select public.is_member()));

-- Admin maintains custom controls and their mappings.
create policy controls_write_admin on public.controls for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy mappings_write_admin on public.control_mappings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

revoke all on public.frameworks, public.framework_requirements, public.controls, public.control_mappings,
  public.question_profiles, public.question_profile_frameworks, public.questionnaires, public.questionnaire_items
  from anon, authenticated;
grant select on public.frameworks, public.framework_requirements, public.question_profiles,
  public.question_profile_frameworks, public.questionnaires, public.questionnaire_items to authenticated;
grant select, insert, update on public.controls to authenticated;
grant select, insert, delete on public.control_mappings to authenticated;

commit;
