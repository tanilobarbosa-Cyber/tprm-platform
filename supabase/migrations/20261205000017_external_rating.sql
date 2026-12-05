-- =====================================================================
-- TPRM Platform - Migration 017: external rating (outside-in score)
--
--   Market pattern (SecurityScorecard, BitSight, UpGuard): a score of the
--   vendor's internet-facing posture, from its domain only. Here it uses
--   PASSIVE, FREE, PUBLIC sources only:
--     e-mail      SPF and DMARC (public DNS, DNS over HTTPS)
--     tls         certificate and protocol of https://<domain>
--     http        security headers of the same request; http -> https
--     surface     subdomains in Certificate Transparency logs (crt.sh)
--     dnssec      domain signed (DNS over HTTPS, AD flag)
--   NO active scanning: no port scan, no vulnerability scan, no brute
--   force, no request to any subdomain. Doing that on a third party
--   without written authorization is a legal risk (Lei 12.737/2012) and
--   breaks provider terms.
--
--   * The app server collects FACTS; the database computes the score and
--     the surface findings (external_score), so the rule is one place
--     and versioned (rule_version). Category weights:
--       e-mail 30 · tls 25 · http 20 · surface 15 · dnssec 10
--     A category without data (e.g. crt.sh down) is left out and the
--     weights are re-normalised. Grade: A >= 90 · B >= 80 · C >= 60 ·
--     D >= 40 · E < 40.
--   * vendors.domain: set by staff, audited (existing vendors trigger).
--   * Manual run: staff with MFA, at most 1 per vendor every 10 minutes.
--   * Weekly run (Vercel Cron): the server has NO service key; it uses a
--     scan key (only the SHA-256 is stored), from rotate_scan_key().
--   * Scans are append-only (history); nobody updates or deletes them.
--
-- SYNTHETIC DATA ONLY: vendors stay fictitious. A real domain is used
-- only as a technical demonstration of public data.
-- Run once in Supabase > SQL Editor, after 016.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Vendor domain
-- ---------------------------------------------------------------------
alter table public.vendors
  add column domain text
    check (domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$' and char_length(domain) <= 253);

grant update (domain) on public.vendors to authenticated;

-- ---------------------------------------------------------------------
-- 2. Scans (append-only history)
-- ---------------------------------------------------------------------
create table public.external_scans (
  id               uuid primary key default gen_random_uuid(),
  vendor_id        uuid not null references public.vendors (id) on delete cascade,
  domain           text not null,
  scanned_at       timestamptz not null default now(),
  source           text not null default 'passivo_interno' check (source in ('passivo_interno', 'importado')),
  trigger_kind     text not null check (trigger_kind in ('manual', 'agendado')),
  rule_version     text not null,
  score_total      smallint check (score_total between 0 and 100),
  grade            text check (grade in ('A', 'B', 'C', 'D', 'E')),
  score_email      smallint check (score_email between 0 and 100),
  score_tls        smallint check (score_tls between 0 and 100),
  score_headers    smallint check (score_headers between 0 and 100),
  score_surface    smallint check (score_surface between 0 and 100),
  score_dnssec     smallint check (score_dnssec between 0 and 100),
  subdomain_count  integer,
  findings         jsonb not null default '[]' check (jsonb_typeof(findings) = 'array'),
  raw              jsonb not null check (jsonb_typeof(raw) = 'object' and pg_column_size(raw) <= 65536),
  scanned_by       uuid references auth.users (id) on delete set null
);

create index external_scans_vendor_idx on public.external_scans (vendor_id, scanned_at desc);

create trigger external_scans_audit
  after insert or update or delete on public.external_scans
  for each row execute function public.audit_row_change();

alter table public.external_scans enable row level security;
alter table public.external_scans force row level security;
create policy external_scans_select_member on public.external_scans
  for select to authenticated using ((select public.is_member()));
revoke all on public.external_scans from anon, authenticated;
grant select on public.external_scans to authenticated;

-- ---------------------------------------------------------------------
-- 3. Rule: facts -> scores + findings (pure function, versioned)
-- ---------------------------------------------------------------------
-- Facts (built by lib/external/scan.ts):
-- { "email":   {"spf": "hard"|"soft"|"neutral"|"pass_all"|"multiple"|"none",
--               "dmarc": "reject"|"quarantine"|"none"|"missing", "dmarc_pct": 0-100},
--   "tls":     {"reachable": bool, "cert_valid": bool, "hostname_ok": bool,
--               "days_left": int, "protocol": "TLSv1.3"|"TLSv1.2"|...},
--   "http":    {"https_ok": bool, "redirects_https": bool|null, "hsts_max_age": int|null,
--               "csp": bool, "frame_protection": bool, "nosniff": bool},
--   "surface": {"available": bool, "subdomains": int, "sensitive": [names]},
--   "dnssec":  {"available": bool, "signed": bool} }
create or replace function public.external_score(p_facts jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  e   jsonb := coalesce(p_facts -> 'email', '{}');
  t   jsonb := coalesce(p_facts -> 'tls', '{}');
  h   jsonb := coalesce(p_facts -> 'http', '{}');
  s   jsonb := coalesce(p_facts -> 'surface', '{}');
  d   jsonb := coalesce(p_facts -> 'dnssec', '{}');
  f   jsonb := '[]';
  v_email int; v_tls int; v_http int; v_surf int; v_dns int;
  v_total int; v_grade text;
  v_spf text := coalesce(e ->> 'spf', 'none');
  v_dmarc text := coalesce(e ->> 'dmarc', 'missing');
  v_days int := (t ->> 'days_left')::int;
  v_hsts int := (h ->> 'hsts_max_age')::int;
  v_sens int := coalesce(jsonb_array_length(s -> 'sensitive'), 0);
  v_subs int := coalesce((s ->> 'subdomains')::int, 0);
begin
  -- E-mail (SPF up to 40, DMARC up to 60)
  if p_facts ? 'email' then
    v_email := case v_spf when 'hard' then 40 when 'soft' then 30 when 'neutral' then 10 when 'multiple' then 10 else 0 end
             + case v_dmarc when 'reject' then 60 when 'quarantine' then 45 when 'none' then 15 else 0 end;
    if v_dmarc in ('reject', 'quarantine') and coalesce((e ->> 'dmarc_pct')::int, 100) < 100 then
      v_email := v_email - 10;
    end if;
    if v_spf = 'none' then
      f := f || jsonb_build_object('category', 'email', 'severity', 'alto', 'title', 'Sem registro SPF',
             'recommendation', 'Publicar SPF terminando em -all ou ~all.');
    elsif v_spf = 'pass_all' then
      f := f || jsonb_build_object('category', 'email', 'severity', 'alto', 'title', 'SPF com +all (qualquer servidor pode enviar)',
             'recommendation', 'Trocar +all por -all.');
    elsif v_spf = 'multiple' then
      f := f || jsonb_build_object('category', 'email', 'severity', 'medio', 'title', 'Mais de um registro SPF (inválido)',
             'recommendation', 'Unificar em um único registro SPF.');
    elsif v_spf = 'neutral' then
      f := f || jsonb_build_object('category', 'email', 'severity', 'medio', 'title', 'SPF neutro (?all)',
             'recommendation', 'Usar -all ou ~all.');
    end if;
    if v_dmarc = 'missing' then
      f := f || jsonb_build_object('category', 'email', 'severity', 'alto', 'title', 'Sem DMARC: domínio fácil de falsificar em phishing',
             'recommendation', 'Publicar _dmarc com p=quarantine ou p=reject.');
    elsif v_dmarc = 'none' then
      f := f || jsonb_build_object('category', 'email', 'severity', 'medio', 'title', 'DMARC só monitora (p=none)',
             'recommendation', 'Evoluir para p=quarantine e depois p=reject.');
    end if;
  end if;

  -- TLS (certificate 50, protocol 50)
  if p_facts ? 'tls' then
    if not coalesce((t ->> 'reachable')::boolean, false) then
      v_tls := 0;
      f := f || jsonb_build_object('category', 'tls', 'severity', 'alto', 'title', 'HTTPS indisponível no domínio principal',
             'recommendation', 'Publicar o site com certificado válido.');
    else
      v_tls := case when coalesce((t ->> 'cert_valid')::boolean, false) and coalesce((t ->> 'hostname_ok')::boolean, false) then 50 else 0 end
             + case t ->> 'protocol' when 'TLSv1.3' then 50 when 'TLSv1.2' then 40 else 0 end;
      if not (coalesce((t ->> 'cert_valid')::boolean, false) and coalesce((t ->> 'hostname_ok')::boolean, false)) then
        f := f || jsonb_build_object('category', 'tls', 'severity', 'alto', 'title', 'Certificado inválido, vencido ou de outro nome',
               'recommendation', 'Renovar o certificado com o nome correto.');
      elsif v_days is not null and v_days < 15 then
        v_tls := v_tls - 10;
        f := f || jsonb_build_object('category', 'tls', 'severity', 'medio', 'title', format('Certificado vence em %s dia(s)', v_days),
               'recommendation', 'Automatizar a renovação.');
      end if;
      if coalesce(t ->> 'protocol', '') not in ('TLSv1.3', 'TLSv1.2') then
        f := f || jsonb_build_object('category', 'tls', 'severity', 'alto', 'title', 'Protocolo TLS antigo negociado',
               'recommendation', 'Aceitar só TLS 1.2 e 1.3.');
      end if;
    end if;
  end if;

  -- HTTP headers (redirect 25, HSTS 25, CSP 20, frame 15, nosniff 15)
  if p_facts ? 'http' then
    if not coalesce((h ->> 'https_ok')::boolean, false) then
      v_http := 0;
    else
      v_http := case when coalesce((h ->> 'redirects_https')::boolean, false) then 25 else 0 end
              + case when v_hsts >= 15552000 then 25 when v_hsts > 0 then 15 else 0 end
              + case when coalesce((h ->> 'csp')::boolean, false) then 20 else 0 end
              + case when coalesce((h ->> 'frame_protection')::boolean, false) then 15 else 0 end
              + case when coalesce((h ->> 'nosniff')::boolean, false) then 15 else 0 end;
      if (h ->> 'redirects_https')::boolean is false then
        f := f || jsonb_build_object('category', 'http', 'severity', 'medio', 'title', 'HTTP não redireciona para HTTPS',
               'recommendation', 'Redirecionar a porta 80 para HTTPS (301/308).');
      end if;
      if coalesce(v_hsts, 0) = 0 then
        f := f || jsonb_build_object('category', 'http', 'severity', 'medio', 'title', 'Sem HSTS',
               'recommendation', 'Enviar Strict-Transport-Security com max-age de pelo menos 6 meses.');
      end if;
      if not coalesce((h ->> 'csp')::boolean, false) then
        f := f || jsonb_build_object('category', 'http', 'severity', 'baixo', 'title', 'Sem Content-Security-Policy',
               'recommendation', 'Definir uma CSP para reduzir XSS.');
      end if;
      if not coalesce((h ->> 'frame_protection')::boolean, false) then
        f := f || jsonb_build_object('category', 'http', 'severity', 'baixo', 'title', 'Sem proteção contra clickjacking',
               'recommendation', 'X-Frame-Options ou CSP frame-ancestors.');
      end if;
    end if;
  end if;

  -- Surface (subdomains in public certificates)
  if coalesce((s ->> 'available')::boolean, false) then
    v_surf := greatest(0, 100 - least(60, v_sens * 10)
                         - case when v_subs > 200 then 20 when v_subs > 50 then 10 else 0 end);
    if v_sens > 0 then
      f := f || jsonb_build_object('category', 'surface', 'severity', 'medio',
             'title', format('%s subdomínio(s) com nome sensível em certificados públicos', v_sens),
             'recommendation', 'Confirmar com o fornecedor se ambientes de teste, VPN ou admin estão expostos e protegidos.');
    end if;
  end if;

  -- DNSSEC
  if coalesce((d ->> 'available')::boolean, false) then
    v_dns := case when coalesce((d ->> 'signed')::boolean, false) then 100 else 0 end;
    if v_dns = 0 then
      f := f || jsonb_build_object('category', 'dnssec', 'severity', 'baixo', 'title', 'Domínio sem DNSSEC',
             'recommendation', 'Assinar a zona com DNSSEC.');
    end if;
  end if;

  if v_email is not null then v_email := greatest(v_email, 0); end if;
  if v_tls is not null then v_tls := greatest(v_tls, 0); end if;
  select round(sum(sc * w)::numeric / nullif(sum(w), 0))::int into v_total
  from (values (v_email, 30), (v_tls, 25), (v_http, 20), (v_surf, 15), (v_dns, 10)) x(sc, w)
  where sc is not null;
  v_grade := case when v_total is null then null when v_total >= 90 then 'A' when v_total >= 80 then 'B'
                  when v_total >= 60 then 'C' when v_total >= 40 then 'D' else 'E' end;

  return jsonb_build_object('rule_version', 'EXT-v1', 'total', v_total, 'grade', v_grade,
    'email', v_email, 'tls', v_tls, 'http', v_http, 'surface', v_surf, 'dnssec', v_dns,
    'subdomains', case when coalesce((s ->> 'available')::boolean, false) then v_subs end,
    'findings', f);
end;
$$;

revoke all on function public.external_score(jsonb) from public, anon;
grant execute on function public.external_score(jsonb) to authenticated;

-- Internal insert used by both entry points.
create or replace function public.external_scan_insert(p_vendor uuid, p_domain text, p_facts jsonb, p_trigger text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r  jsonb := public.external_score(p_facts);
  v_id uuid;
begin
  insert into public.external_scans (vendor_id, domain, trigger_kind, rule_version, score_total, grade, score_email,
    score_tls, score_headers, score_surface, score_dnssec, subdomain_count, findings, raw, scanned_by)
  values (p_vendor, p_domain, p_trigger, v_r ->> 'rule_version', (v_r ->> 'total')::int, v_r ->> 'grade',
    (v_r ->> 'email')::int, (v_r ->> 'tls')::int, (v_r ->> 'http')::int, (v_r ->> 'surface')::int, (v_r ->> 'dnssec')::int,
    (v_r ->> 'subdomains')::int, v_r -> 'findings', p_facts, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.external_scan_insert(uuid, text, jsonb, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Manual run (staff, MFA, rate limited)
-- ---------------------------------------------------------------------
create or replace function public.record_external_scan(p_vendor uuid, p_domain text, p_facts jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domain text;
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin roda a nota externa';
  end if;
  select domain into v_domain from public.vendors where id = p_vendor;
  if v_domain is null then
    raise exception 'Cadastre o domínio do fornecedor antes de rodar a nota externa';
  end if;
  if v_domain <> p_domain then
    raise exception 'O domínio analisado não é o domínio cadastrado do fornecedor';
  end if;
  if exists (select 1 from public.external_scans where vendor_id = p_vendor and scanned_at > now() - interval '10 minutes') then
    raise exception 'Aguarde 10 minutos entre duas análises do mesmo fornecedor';
  end if;
  if jsonb_typeof(p_facts) <> 'object' then
    raise exception 'Resultado da análise inválido';
  end if;
  return public.external_scan_insert(p_vendor, p_domain, p_facts, 'manual');
end;
$$;

revoke all on function public.record_external_scan(uuid, text, jsonb) from public, anon;
grant execute on function public.record_external_scan(uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Weekly run (Vercel Cron, scan key, no service key)
-- ---------------------------------------------------------------------
create table public.external_scan_keys (
  id          boolean primary key default true check (id),
  key_hash    bytea not null,
  rotated_at  timestamptz not null default now(),
  rotated_by  uuid
);

alter table public.external_scan_keys enable row level security;
alter table public.external_scan_keys force row level security;
revoke all on public.external_scan_keys from anon, authenticated;

create or replace function public.rotate_scan_key()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Somente admin gera a chave da nota externa';
  end if;
  insert into public.external_scan_keys (id, key_hash, rotated_at, rotated_by)
  values (true, sha256(convert_to(v_key, 'UTF8')), now(), auth.uid())
  on conflict (id) do update set key_hash = excluded.key_hash, rotated_at = now(), rotated_by = auth.uid();
  insert into public.audit_log (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(), coalesce(public.app_role(), current_user::text), 'UPDATE', 'external_scan_keys', 'rotate', null,
          jsonb_build_object('rotated_at', now()));
  return v_key;
end;
$$;

revoke all on function public.rotate_scan_key() from public, anon;
grant execute on function public.rotate_scan_key() to authenticated;

create or replace function public.scan_key_ok(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_key ~ '^[0-9a-f]{64}$'
     and exists (select 1 from public.external_scan_keys where key_hash = sha256(convert_to(p_key, 'UTF8')));
$$;

revoke all on function public.scan_key_ok(text) from public, anon, authenticated;

-- Vendors due for the weekly run: domain set, not closed, last scan > 6 days.
create or replace function public.external_scan_due(p_key text, p_limit int default 3)
returns table (vendor_id uuid, domain text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.scan_key_ok(p_key) then
    raise exception 'Chave inválida';
  end if;
  return query
    select v.id, v.domain from public.vendors v
    where v.domain is not null and v.status not in ('encerrado')
      and not exists (select 1 from public.external_scans s where s.vendor_id = v.id and s.scanned_at > now() - interval '6 days')
    order by (select max(s.scanned_at) from public.external_scans s where s.vendor_id = v.id) nulls first, v.id
    limit least(greatest(p_limit, 1), 10);
end;
$$;

revoke all on function public.external_scan_due(text, int) from public, authenticated;
grant execute on function public.external_scan_due(text, int) to anon;

create or replace function public.record_external_scan_by_key(p_key text, p_vendor uuid, p_domain text, p_facts jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.scan_key_ok(p_key) then
    raise exception 'Chave inválida';
  end if;
  if not exists (select 1 from public.vendors where id = p_vendor and domain = p_domain) then
    raise exception 'O domínio analisado não é o domínio cadastrado do fornecedor';
  end if;
  if exists (select 1 from public.external_scans where vendor_id = p_vendor and scanned_at > now() - interval '6 days') then
    raise exception 'Este fornecedor já foi analisado nesta semana';
  end if;
  if jsonb_typeof(p_facts) <> 'object' then
    raise exception 'Resultado da análise inválido';
  end if;
  return public.external_scan_insert(p_vendor, p_domain, p_facts, 'agendado');
end;
$$;

revoke all on function public.record_external_scan_by_key(text, uuid, text, jsonb) from public, authenticated;
grant execute on function public.record_external_scan_by_key(text, uuid, text, jsonb) to anon;

commit;
