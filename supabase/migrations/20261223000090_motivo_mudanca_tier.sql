-- 090 (UX-17d, página 14 do desenho): editar fornecedor com o motivo da mudança de tier.
--
-- O que muda:
--   1. vendors.change_reason guarda o motivo da última edição que mudou a classificação. Como a
--      tabela já tem o gatilho de trilha (vendors_audit), o motivo entra na trilha junto com o
--      tier antigo e o novo, no mesmo registro.
--   2. Gatilho vendors_zz_tier_reason: quando uma pessoa (papel da API) muda o tier ao editar o
--      cadastro, o banco exige um motivo novo (pelo menos 10 caracteres, diferente do anterior).
--      O nome começa com "zz" para rodar depois de vendors_compute, que recalcula o tier
--      (gatilhos BEFORE do mesmo evento rodam em ordem alfabética).
--      O caminho confiável (SQL Editor, cargas, cron: private.trusted_backend()) fica de fora.
--      Só vale para UPDATE que mexe nas respostas de classificação. A resposta do fornecedor no
--      portal (integration_answer_vendor) não pede motivo: quem decide o tier ali é o fornecedor
--      e a divergência já tem o próprio motivo (integration_override_reason, 030).
--
-- Só dados sintéticos. Sem mudança de regra de tier (vendors_compute segue o da 072).
begin;

alter table public.vendors
  add column if not exists change_reason text;

alter table public.vendors
  drop constraint if exists vendors_change_reason_len;
alter table public.vendors
  add constraint vendors_change_reason_len check (change_reason is null or char_length(change_reason) <= 500);

-- 039: a leitura de vendors é coluna a coluna.
grant select (change_reason) on public.vendors to authenticated;

create or replace function private.vendors_tier_reason()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.trusted_backend() then
    return new;
  end if;
  if old.tier is not null and new.tier is distinct from old.tier then
    if char_length(btrim(coalesce(new.change_reason, ''))) < 10
       or new.change_reason is not distinct from old.change_reason then
      raise exception 'Esta mudança altera o tier: escreva o motivo (mínimo 10 caracteres)'
        using errcode = 'check_violation';
    end if;
    new.change_reason := btrim(new.change_reason);
  end if;
  return new;
end;
$$;
revoke all on function private.vendors_tier_reason() from public;

drop trigger if exists vendors_zz_tier_reason on public.vendors;
create trigger vendors_zz_tier_reason
  before update of t_data_type, t_access_level, t_business_crit, t_volume,
                   integration_answer_analyst, integration_scenarios, integration_essential
  on public.vendors
  for each row execute function private.vendors_tier_reason();

notify pgrst, 'reload schema';

commit;
