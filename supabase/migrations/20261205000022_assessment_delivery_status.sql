-- =====================================================================
-- TPRM Platform - Migration 022: delivery status of a sent questionnaire
--
--   The analyst sees who was notified when an assessment was sent
--   (migration 012: every ACTIVE portal contact of the vendor gets a bell
--   notification, and migration 013 e-mails it), and the status of each:
--   e-mail sent / pending / skipped / error, and bell read or not.
--   * Read-only function for staff (analyst or admin with MFA). The
--     notifications table stays closed to direct reads.
--   * Returns only the contact's name and e-mail and the timestamps;
--     never the message body.
--
-- SYNTHETIC DATA ONLY. Run once in Supabase > SQL Editor, after 021.
-- =====================================================================

begin;

create or replace function public.assessment_delivery(p_assessment uuid)
returns table (contact_name text, contact_email text, notified_at timestamptz,
               email_status text, emailed_at timestamptz, read_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Somente analista ou admin vê o envio';
  end if;
  return query
    select c.name, c.email, n.created_at,
           case when n.email_status is not null then n.email_status
                when n.emailed_at is null then 'pendente' else 'enviado' end,
           n.emailed_at, n.read_at
    from public.notifications n
    join public.vendor_contacts c on c.id = n.contact_id
    where n.kind = 'questionario_enviado' and n.ref_id = p_assessment
    order by n.created_at desc, c.name;
end;
$$;

revoke all on function public.assessment_delivery(uuid) from public, anon;
grant execute on function public.assessment_delivery(uuid) to authenticated;

commit;
