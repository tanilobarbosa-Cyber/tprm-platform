-- 111: registro de riscos com número fixo e plano de verdade (itens 39, 91 e 92; a área serve à busca do 105). Só dados sintéticos.
-- Depende da 110. Pode rodar mais de uma vez.
begin;

-- 1. Número fixo do risco (39 e 92): RISCO-NNN, dado pelo banco no registro. Não muda e não é reusado.
create sequence if not exists public.vendor_risks_code_seq;
revoke all on sequence public.vendor_risks_code_seq from public, anon, authenticated;
alter table public.vendor_risks add column if not exists code text;
do $$
begin
  if exists (select 1 from public.vendor_risks where code is null) then
    -- Coluna nova, pela ordem de registro. Os gatilhos param só aqui dentro, para não virar "mudança" de cada risco.
    alter table public.vendor_risks disable trigger user;
    update public.vendor_risks r
       set code = 'RISCO-' || lpad(x.n::text, greatest(3, length(x.n::text)), '0')
      from (select id, row_number() over (order by created_at, id)
                       + coalesce((select max(substr(code, 7)::bigint) from public.vendor_risks), 0) as n
              from public.vendor_risks where code is null) x
     where x.id = r.id;
    alter table public.vendor_risks enable trigger user;
    perform setval('public.vendor_risks_code_seq', (select max(substr(code, 7)::bigint) from public.vendor_risks));
  end if;
end;
$$;
alter table public.vendor_risks alter column code set not null;
alter table public.vendor_risks drop constraint if exists vendor_risks_code_check;
alter table public.vendor_risks add constraint vendor_risks_code_check check (code ~ '^RISCO-[0-9]{3,}$');
create unique index if not exists vendor_risks_code_key on public.vendor_risks (code);

create or replace function private.vendor_risks_code() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare
  v_n bigint;
begin
  if tg_op = 'INSERT' then
    v_n := nextval('public.vendor_risks_code_seq');
    new.code := 'RISCO-' || lpad(v_n::text, greatest(3, length(v_n::text)), '0');
  else
    new.code := old.code;
  end if;
  return new;
end;
$function$;
revoke all on function private.vendor_risks_code() from public, anon, authenticated;
drop trigger if exists vendor_risks_code on public.vendor_risks;
create trigger vendor_risks_code before insert or update on public.vendor_risks
  for each row execute function private.vendor_risks_code();

-- 2. Existe plano? (91) Ação não cancelada no risco ou num achado ligado a ele. Nulo para quem não vê o risco.
create or replace function public.risk_has_plan(p_risk uuid) returns boolean
language sql stable security definer set search_path to '' as $function$
  select case when public.has_mfa() and public.can_see_risk(p_risk) then
    exists (select 1 from public.remediation_actions a
             where a.status <> 'cancelada'
               and (a.risk_id = p_risk
                    or a.finding_id in (select fr.finding_id from public.finding_risks fr where fr.risk_id = p_risk))) end;
$function$;
revoke all on function public.risk_has_plan(uuid) from public, anon;
grant execute on function public.risk_has_plan(uuid) to authenticated;

-- 3. A visão ganha número, área do fornecedor e plano. A RLS de quem lê continua valendo (security_invoker).
create or replace view public.risk_register with (security_invoker = true) as
 SELECT r.id,
    r.source,
    r.source_ref,
    r.vendor_id,
    v.name AS vendor_name,
    v.is_critical AS vendor_is_critical,
    r.title,
    r.category,
    r.inherent_score,
    r.residual_score,
    risk_level(r.residual_score::integer) AS residual_level,
    r.target_score,
    r.response,
    r.status,
    r.risk_owner_id,
    r.due_date,
    r.next_review_at,
    r.is_demo,
    r.created_at,
    r.updated_at,
    a.status AS acceptance_status,
    a.valid_until AS acceptance_valid_until,
    l.status AS last_closed_acceptance_status,
    l.closed_at AS last_closed_acceptance_at,
    ap.max_residual AS appetite,
    ap.max_residual IS NOT NULL AND r.residual_score > ap.max_residual AS above_appetite,
    r.code,
    v.area_id AS vendor_area_id,
    risk_has_plan(r.id) AS has_plan
   FROM vendor_risks r
     LEFT JOIN vendors v ON v.id = r.vendor_id
     LEFT JOIN risk_appetite ap ON ap.category = r.category AND ap.status = 'vigente'::text
     LEFT JOIN LATERAL ( SELECT x.status,
            x.valid_until
           FROM risk_acceptances x
          WHERE x.risk_id = r.id AND (x.status = ANY (ARRAY['pendente'::text, 'aprovado'::text]))
          ORDER BY x.created_at DESC
         LIMIT 1) a ON true
     LEFT JOIN LATERAL ( SELECT x.status,
            x.closed_at
           FROM risk_acceptances x
          WHERE x.risk_id = r.id AND (x.status = ANY (ARRAY['vencido'::text, 'invalidado'::text]))
          ORDER BY x.closed_at DESC NULLS LAST
         LIMIT 1) l ON true;
grant select on public.risk_register to authenticated;

notify pgrst, 'reload schema';
commit;
