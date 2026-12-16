-- 046: a foto diária dos indicadores deixa de ser lida pelo dono de risco.
--
-- Achado no redesenho da tela (16/12/2026). A foto em indicator_snapshots é da empresa inteira
-- (043), mas a RLS deixava todo membro ler. O dono de risco vê os indicadores só do próprio
-- escopo (privacy_indicators e tprm_risk_indicators recortam por área e fornecedor). Lendo a
-- tabela direto pela API, ele via os totais da empresa: só números, nenhum item, mas fora da
-- necessidade de conhecer. Agora a leitura exige membro que não seja dono de risco. A tela já não
-- mostra a tendência a ele (decisão de 16/12/2026; a tendência por área fica para depois).
-- A escrita continua só pelas funções da 043 e da 045 (security definer). Idempotente.

begin;

drop policy if exists indicator_snapshots_select on public.indicator_snapshots;
create policy indicator_snapshots_select on public.indicator_snapshots
  for select to authenticated
  using ((select coalesce(public.is_member() and public.app_role() <> 'risk_owner', false)));

commit;
