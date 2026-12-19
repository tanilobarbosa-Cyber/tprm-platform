-- =====================================================================
-- TPRM Platform - Migração 049: leitura de evidência com o escopo do dono de risco
--
--   Achado do PR 102 (16/12/2026), etapa 1.1 do ROADMAP.
--
--   Problema: can_read_evidence() (015, refeita na 023) liberava a leitura
--   do arquivo para QUALQUER membro interno (is_member()). A 040 restringiu
--   o dono de risco às áreas dele nas TABELAS (evidence_files,
--   answer_evidence_files), mas a política do bucket "evidencias" continuava
--   usando can_read_evidence(). Um dono de risco de outra área conseguia
--   baixar a evidência de um fornecedor que não vê, se soubesse o caminho do
--   arquivo (uuid aleatório: baixa probabilidade, mas é falha de controle de
--   acesso, ISO 27001 A.5.15 e A.8.3; LGPD art. 46).
--
--   Correção: o mesmo escopo da 040 e da 046.
--     * Evidência de ação do plano (<ação>/<arquivo>): lê quem vê todos os
--       fornecedores, quem vê o fornecedor da ação (can_see_vendor) ou o dono
--       da ação, como na política de remediation_actions (040).
--     * Evidência do questionário (q/<avaliação>/<pergunta>/<arquivo>): lê
--       quem vê todos os fornecedores ou quem vê o fornecedor da avaliação.
--     * Contato do fornecedor: igual à 023 (só o próprio fornecedor).
--   Arquivo de encerramento de risco (r/..., 046) já tinha escopo próprio
--   (can_read_risk_file) e não muda.
--
--   Quem usa esta função e passa a respeitar o escopo: a política
--   evidencias_select do Storage, evidence_file_path() (link assinado de
--   60 s) e o caminho de leitura da 046.
--
-- SÓ DADOS SINTÉTICOS. Rodar uma vez no Supabase > SQL Editor, depois da 048.
-- Primeiro na homologação, depois na demo (promoção única, etapa 5).
-- =====================================================================

begin;

create or replace function public.can_read_evidence(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_action uuid := public.evidence_path_action(p_path);
  v_q      record;
  v_vendor uuid;
  v_owner  uuid;
  v_c      public.vendor_contacts%rowtype;
begin
  select * into v_q from public.answer_evidence_path(p_path);
  if v_action is null and v_q.q_assessment is null then
    return false;
  end if;

  -- Fornecedor (e dono, no caso de ação) a que o arquivo pertence.
  if v_action is not null then
    select a.vendor_id, a.owner_id into v_vendor, v_owner from public.remediation_actions a where a.id = v_action;
  else
    select a.vendor_id into v_vendor from public.assessments a where a.id = v_q.q_assessment;
  end if;
  if v_vendor is null then
    return false;
  end if;

  -- Equipe interna: mesmo escopo das tabelas (040). Antes: qualquer membro.
  if public.is_member() then
    return public.sees_all_vendors()
        or public.can_see_vendor(v_vendor)
        or (v_owner is not null and v_owner = auth.uid());
  end if;

  -- Contato do fornecedor: só o próprio fornecedor (como na 023).
  v_c := public.current_vendor_contact();
  if v_c.id is null or v_c.vendor_id <> v_vendor then
    return false;
  end if;
  if v_action is not null then
    return exists (select 1 from public.remediation_actions a where a.id = v_action and a.visible_to_vendor);
  end if;
  return true;
end;
$$;

revoke all on function public.can_read_evidence(text) from public, anon;
grant execute on function public.can_read_evidence(text) to authenticated;

commit;
