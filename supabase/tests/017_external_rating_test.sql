-- Manual test for migration 017 (external rating). Run on a THROWAWAY database
-- (local Postgres with an auth shim), never on production. Self-contained. Synthetic data only.
\set ON_ERROR_STOP 0
reset role;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000017a1'),('00000000-0000-0000-0000-0000000017d1'),('00000000-0000-0000-0000-0000000017c1') on conflict do nothing;
insert into public.profiles (user_id, role, display_name) values
 ('00000000-0000-0000-0000-0000000017a1','analyst','Analista 017'),('00000000-0000-0000-0000-0000000017d1','admin','Admin 017'),
 ('00000000-0000-0000-0000-0000000017c1','ciso','CISO 017') on conflict do nothing;
insert into public.vendors (id, name, service_category, is_demo) values ('17171717-0000-4000-8000-000000000001','Fornecedor Externo Sintético','SaaS', true);

\echo '=== 1. Rule: perfect facts -> 100 / A, no findings'
select (r->>'total')::int as total, r->>'grade' as grade, jsonb_array_length(r->'findings') as findings
from (select public.external_score('{"email":{"spf":"hard","dmarc":"reject","dmarc_pct":100},
  "tls":{"reachable":true,"cert_valid":true,"hostname_ok":true,"days_left":60,"protocol":"TLSv1.3"},
  "http":{"https_ok":true,"redirects_https":true,"hsts_max_age":31536000,"csp":true,"frame_protection":true,"nosniff":true},
  "surface":{"available":true,"subdomains":10,"sensitive":[]},"dnssec":{"available":true,"signed":true}}') r) x;

\echo '=== 2. Weak facts'
select r->>'email' email, r->>'tls' tls, r->>'http' http, r->>'surface' surface, r->>'dnssec' dnssec, r->>'total' total, r->>'grade' grade,
       (select string_agg(f->>'severity'||':'||(f->>'title'), ' | ') from jsonb_array_elements(r->'findings') f) findings
from (select public.external_score('{"email":{"spf":"none","dmarc":"none"},
  "tls":{"reachable":true,"cert_valid":true,"hostname_ok":true,"days_left":5,"protocol":"TLSv1.2"},
  "http":{"https_ok":true,"redirects_https":false,"hsts_max_age":null,"csp":false,"frame_protection":true,"nosniff":false},
  "surface":{"available":true,"subdomains":80,"sensitive":["vpn.x.com","dev.x.com"]},"dnssec":{"available":true,"signed":false}}') r) x;
\echo 'expected: email 15, tls 80, http 15, surface 70, dnssec 0 -> total round((15*30+80*25+15*20+70*15+0)/100)=38 E'

\echo '=== 3. crt.sh and DNSSEC unavailable -> categories left out, weights renormalised'
select r->>'surface' surface, r->>'dnssec' dnssec, r->>'total' total from (select public.external_score('{"email":{"spf":"hard","dmarc":"reject"},
  "tls":{"reachable":true,"cert_valid":true,"hostname_ok":true,"days_left":60,"protocol":"TLSv1.3"},
  "http":{"https_ok":true,"redirects_https":true,"hsts_max_age":31536000,"csp":true,"frame_protection":true,"nosniff":true},
  "surface":{"available":false},"dnssec":{"available":false}}') r) x;
\echo 'expected: null null 100'

\echo '=== 4. HTTPS down -> tls 0, http 0, high finding'
select r->>'tls' tls, r->>'http' http from (select public.external_score('{"tls":{"reachable":false},"http":{"https_ok":false}}') r) x;

set role authenticated;
\echo '=== 5. Analyst WITHOUT MFA cannot set domain or record (0 rows / error)'
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000017a1',false), set_config('request.jwt.claims','{"aal":"aal1"}',false);
update public.vendors set domain='exemplo-fornecedor.com.br' where id='17171717-0000-4000-8000-000000000001';
select public.record_external_scan('17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br','{}');

\echo '=== 6. Analyst with MFA: record before domain (error); bad domain (error); IP as domain (error); good domain'
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
select public.record_external_scan('17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br','{}');
update public.vendors set domain='Exemplo Fornecedor' where id='17171717-0000-4000-8000-000000000001';
update public.vendors set domain='10.0.0.1' where id='17171717-0000-4000-8000-000000000001';
update public.vendors set domain='exemplo-fornecedor.com.br' where id='17171717-0000-4000-8000-000000000001';

\echo '=== 7. Other domain than registered (error); ok; second within 10 min (error)'
select public.record_external_scan('17171717-0000-4000-8000-000000000001','outro.com','{}');
select public.record_external_scan('17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br',
  '{"email":{"spf":"soft","dmarc":"quarantine"},"tls":{"reachable":true,"cert_valid":true,"hostname_ok":true,"days_left":40,"protocol":"TLSv1.3"},"http":{"https_ok":true,"redirects_https":true,"hsts_max_age":31536000,"csp":false,"frame_protection":true,"nosniff":true},"surface":{"available":true,"subdomains":12,"sensitive":["staging.exemplo-fornecedor.com.br"]},"dnssec":{"available":true,"signed":false}}') is not null as gravou;
select public.record_external_scan('17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br','{}');
select domain, trigger_kind, rule_version, score_total, grade, score_email, score_tls, score_headers, score_surface, score_dnssec, subdomain_count, jsonb_array_length(findings) nf, scanned_by from public.external_scans;

\echo '=== 8. Nobody writes scans directly (errors)'
insert into public.external_scans (vendor_id, domain, trigger_kind, rule_version, raw) values ('17171717-0000-4000-8000-000000000001','x.com','manual','x','{}');
update public.external_scans set score_total = 100;
delete from public.external_scans;
select count(*) as ainda_1 from public.external_scans;
\echo 'internal insert not callable (error)'
select public.external_scan_insert('17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br','{}','manual');

\echo '=== 9. Scan key: analyst cannot rotate (error); admin can'
select public.rotate_scan_key();
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000017d1',false);
select length(public.rotate_scan_key()) as key_len;
reset role;
select public.rotate_scan_key() as k \gset
set role anon;
select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false);
\echo 'wrong key (error)'
select * from public.external_scan_due('0000000000000000000000000000000000000000000000000000000000000000');
\echo 'right key: vendor was scanned now -> not due (0 rows)'
select count(*) from public.external_scan_due(:'k');
reset role;
update public.external_scans set scanned_at = now() - interval '8 days';
set role anon;
select domain from public.external_scan_due(:'k');
select public.record_external_scan_by_key(:'k','17171717-0000-4000-8000-000000000001','outro.com','{}');
select public.record_external_scan_by_key(:'k','17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br','{"dnssec":{"available":true,"signed":true}}') is not null as gravou_agendado;
\echo 'twice in the week (error)'
select public.record_external_scan_by_key(:'k','17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br','{}');
\echo 'anon cannot read scans or call manual run (errors)'
select count(*) from public.external_scans;
select public.record_external_scan('17171717-0000-4000-8000-000000000001','exemplo-fornecedor.com.br','{}');
reset role;
\echo 'expected: manual 77, agendado 100 (only DNSSEC known)'
select trigger_kind, score_total, scanned_by is null as sem_usuario from public.external_scans order by scanned_at;

\echo '=== 10. Audit trail'
select entity, action, count(*) from public.audit_log where entity in ('external_scans','external_scan_keys') or (entity='vendors' and after->>'domain' is not null) group by 1,2 order by 1,2;
