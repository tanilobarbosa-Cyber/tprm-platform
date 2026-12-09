-- 040: RBAC, necessidade de conhecer do dono de risco (passo 5 do I2b, decisão de 09/12/2026).
--
-- Antes: todo membro lia a carteira inteira (RLS `is_member()` em ~15 tabelas ligadas ao
-- fornecedor). Depois: o dono de risco (`risk_owner`) lê só o que é dele:
--   * fornecedores da área dele (`vendors.area_id = my_area()`) ou de que é dono do negócio
--     (`business_owner_id`), e os fornecedores em que é dono de algum risco;
--   * o que vem com esses fornecedores: avaliações, respostas, revisões, evidências, nota
--     externa, achados, ações, decisões;
--   * riscos: os que ele é dono, mais os dos fornecedores que ele vê; aceites, assinaturas e
--     cartas vêm junto com o risco.
-- Os outros papéis não mudam: admin, analista, CISO, comitê e Encarregado decidem sobre a
-- carteira inteira; o visitante lê tudo na demo (dado sintético).
-- Escrita não muda. Biblioteca, modelos, apetite e configurações continuam para todo membro.
-- O Registro de riscos é uma view security_invoker, então segue estas regras sozinho.
-- Idempotente.

begin;

-- Helpers (security definer: leem as tabelas sem passar pelo RLS delas, sem recursão) -------
create or replace function public.sees_all_vendors()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member() and public.app_role() <> 'risk_owner';
$$;

create or replace function public.can_see_vendor(p_vendor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member() and (
    public.app_role() <> 'risk_owner'
    or exists (
      select 1 from public.vendors v
      where v.id = p_vendor
        and ((v.area_id is not null and v.area_id = public.my_area()) or v.business_owner_id = auth.uid())
    )
    or exists (select 1 from public.vendor_risks r where r.vendor_id = p_vendor and r.risk_owner_id = auth.uid())
  );
$$;

create or replace function public.can_see_risk(p_risk uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_member() and (
    public.app_role() <> 'risk_owner'
    or exists (
      select 1 from public.vendor_risks r
      where r.id = p_risk
        and (r.risk_owner_id = auth.uid() or (r.vendor_id is not null and public.can_see_vendor(r.vendor_id)))
    )
  );
$$;

create or replace function public.can_see_assessment(p_assessment uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.assessments a where a.id = p_assessment and public.can_see_vendor(a.vendor_id));
$$;

create or replace function public.can_see_acceptance(p_acceptance uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.risk_acceptances a where a.id = p_acceptance and public.can_see_risk(a.risk_id));
$$;

do $$
declare f text;
begin
  foreach f in array array['sees_all_vendors()', 'can_see_vendor(uuid)', 'can_see_risk(uuid)',
                           'can_see_assessment(uuid)', 'can_see_acceptance(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Políticas de leitura -------------------------------------------------------------------------
-- Cada tabela troca a política "_select_member" (is_member) por uma "_select_scoped".
do $$
declare
  r record;
  p record;
begin
  for r in
    select * from (values
      ('vendors',                 '(select public.sees_all_vendors()) or public.can_see_vendor(id)'),
      ('assessments',             '(select public.sees_all_vendors()) or public.can_see_vendor(vendor_id)'),
      ('answer_evidence_files',   '(select public.sees_all_vendors()) or public.can_see_vendor(vendor_id)'),
      ('evidence_files',          '(select public.sees_all_vendors()) or public.can_see_vendor(vendor_id)'),
      ('external_scans',          '(select public.sees_all_vendors()) or public.can_see_vendor(vendor_id)'),
      ('findings',                '(select public.sees_all_vendors()) or public.can_see_vendor(vendor_id)'),
      ('vendor_decisions',        '(select public.sees_all_vendors()) or public.can_see_vendor(vendor_id)'),
      ('remediation_actions',     '(select public.sees_all_vendors()) or public.can_see_vendor(vendor_id) or (owner_id = (select auth.uid()) and (select public.is_member()))'),
      ('assessment_answers',      '(select public.sees_all_vendors()) or public.can_see_assessment(assessment_id)'),
      ('answer_reviews',          '(select public.sees_all_vendors()) or public.can_see_assessment(assessment_id)'),
      ('vendor_risks',            '(select public.sees_all_vendors()) or public.can_see_risk(id)'),
      ('finding_risks',           '(select public.sees_all_vendors()) or public.can_see_risk(risk_id)'),
      ('risk_acceptances',        '(select public.sees_all_vendors()) or public.can_see_risk(risk_id)'),
      ('acceptance_approvals',    '(select public.sees_all_vendors()) or public.can_see_acceptance(acceptance_id)'),
      ('risk_acceptance_letters', '(select public.sees_all_vendors()) or public.can_see_acceptance(acceptance_id)')
    ) as t(tbl, expr)
  loop
    -- Remove only the broad member-read policies (qual = is_member()); keep any other SELECT policy.
    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = r.tbl and cmd = 'SELECT'
        and (qual = '( SELECT is_member() AS is_member)' or policyname = r.tbl || '_select_scoped')
    loop
      execute format('drop policy %I on public.%I', p.policyname, r.tbl);
    end loop;
    execute format('create policy %I on public.%I for select to authenticated using (%s)',
                   r.tbl || '_select_scoped', r.tbl, r.expr);
  end loop;
end $$;

commit;

-- Conferência: nenhuma destas tabelas deve ter política de leitura só com is_member() (0 linhas).
select tablename, policyname from pg_policies
where schemaname = 'public' and cmd = 'SELECT' and qual = '( SELECT is_member() AS is_member)'
  and tablename in ('vendors', 'assessments', 'answer_evidence_files', 'evidence_files', 'external_scans',
                    'findings', 'vendor_decisions', 'remediation_actions', 'assessment_answers', 'answer_reviews',
                    'vendor_risks', 'finding_risks', 'risk_acceptances', 'acceptance_approvals', 'risk_acceptance_letters');
