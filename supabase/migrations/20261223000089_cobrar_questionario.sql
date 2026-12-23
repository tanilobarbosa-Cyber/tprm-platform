-- =====================================================================
-- 089 · Cobrar o fornecedor em um clique, com registro (UX-17c, página 17)
--
-- A lista de Avaliações separa o que está com a equipe do que está com o
-- fornecedor. Para o que está com o fornecedor, "Cobrar" manda um lembrete
-- aos contatos ativos do portal (sino e e-mail, como o aviso de prazo).
--
--  - Só analista ou admin com MFA (is_staff).
--  - Só questionário enviado ou em andamento, dentro do prazo: vencido pede
--    prorrogar antes (o portal não abre questionário vencido).
--  - No máximo uma cobrança por dia por questionário (dedupe do aviso e
--    checagem antes).
--  - Registro: reminded_at e reminder_count na própria avaliação, que já
--    tem gatilho de trilha (audit_row_change): fica quem cobrou e quando.
-- =====================================================================

begin;

alter table public.assessments
  add column if not exists reminded_at timestamptz,
  add column if not exists reminder_count integer not null default 0 check (reminder_count >= 0);
comment on column public.assessments.reminded_at is 'UX-17c: última cobrança manual ao fornecedor (remind_assessment).';
comment on column public.assessments.reminder_count is 'UX-17c: quantas cobranças manuais foram feitas.';
-- A tabela usa permissão por coluna para leitura (057): as colunas novas também.
grant select (reminded_at, reminder_count) on public.assessments to authenticated;

create or replace function public.remind_assessment(p_assessment uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.assessments%rowtype;
  v_q text;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_staff() then
    raise exception using message = 'Somente analista ou admin com MFA pode cobrar o fornecedor';
  end if;
  select * into v_a from public.assessments where id = p_assessment for update;
  if v_a.id is null then
    raise exception using message = 'Questionário não encontrado';
  end if;
  if v_a.status not in ('enviado', 'em_andamento') then
    raise exception using message = 'Só dá para cobrar questionário que está com o fornecedor';
  end if;
  if v_a.due_date < v_hoje then
    raise exception using message = 'Prazo vencido: prorrogue o prazo antes de cobrar';
  end if;
  if v_a.reminded_at is not null and (v_a.reminded_at at time zone 'America/Sao_Paulo')::date = v_hoje then
    raise exception using message = 'Este fornecedor já foi cobrado hoje';
  end if;
  if not exists (select 1 from public.vendor_contacts c where c.vendor_id = v_a.vendor_id and c.active) then
    raise exception using message = 'Fornecedor sem contato ativo no portal';
  end if;

  select q.name into v_q from public.questionnaires q where q.id = v_a.questionnaire_id;
  perform public.notify_vendor(
    v_a.vendor_id, 'prazo_proximo',
    'Lembrete: o questionário ' || coalesce(v_q, '') || ' espera sua resposta',
    'Prazo ' || to_char(v_a.due_date, 'DD/MM/YYYY') || '. Entre no portal para continuar de onde parou.',
    v_a.id,
    'cobranca:' || v_a.id || ':' || v_hoje);

  update public.assessments
     set reminded_at = now(), reminder_count = reminder_count + 1
   where id = p_assessment;
  return (select count(*) from public.vendor_contacts c where c.vendor_id = v_a.vendor_id and c.active)::integer;
end;
$$;
revoke all on function public.remind_assessment(uuid) from public, anon;
grant execute on function public.remind_assessment(uuid) to authenticated;

commit;
