-- Prova de homologação da migração 049 (etapa 1.1), para colar no SQL Editor do Supabase.
-- Só leitura: um único SELECT (o SQL Editor mostra só o resultado do último comando).
-- set_config(..., true) vale só durante esta consulta; nada é gravado.
-- Simula o login do dono de risco do RH (dono.rh, aal2) e diz, para cada arquivo do bucket
-- "evidencias", se ele pode ler. Arquivo r/ (encerramento de risco, 046) tem função própria.
select v.name as fornecedor, a.name as area, o.name as arquivo,
       case when o.name like 'r/%' then public.can_read_risk_file(o.name) else public.can_read_evidence(o.name) end as pode_ler
from (select u.id,
             set_config('request.jwt.claim.sub', u.id::text, true),
             set_config('request.jwt.claims', json_build_object('sub', u.id, 'aal', 'aal2')::text, true)
      from auth.users u where u.email like 'dono.rh%' limit 1) s
cross join storage.objects o
left join public.vendors v on v.id = coalesce(
  (select r.vendor_id from public.remediation_actions r where r.id::text = split_part(o.name, '/', 1)),
  (select q.vendor_id from public.assessments q where o.name like 'q/%' and q.id::text = split_part(o.name, '/', 2)),
  (select k.vendor_id from public.vendor_risks k where o.name like 'r/%' and k.id::text = split_part(o.name, '/', 2)))
left join public.business_areas a on a.id = v.area_id
where o.bucket_id = 'evidencias'
order by pode_ler desc, fornecedor;
