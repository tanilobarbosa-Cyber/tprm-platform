-- =====================================================================
-- TPRM Platform - DEMO ROPA (after migration 036, demo_seed.sql and
-- demo_areas.sql). FICTITIOUS DATA ONLY.
--
-- * classifies the role in the processing (migration 035) of 5 demo
--   vendors that still have none (only where the tiering says they
--   handle personal data)
-- * creates 5 fictitious processing operations (ROPA), one of them
--   with sensitive data, one with children, one with international
--   transfer, one under review
-- * links demo vendors to the operations
--
-- Run in Supabase > SQL Editor. Safe to run more than once. If you
-- re-run demo_seed.sql, run demo_areas.sql and this script again
-- (demo vendors are recreated and their links go with them).
-- =====================================================================

begin;

-- 1. Role in the processing, only where it is still empty (never overwrites a choice made in the UI).
update public.vendors v
set privacy_role = 'operador',
    privacy_role_note = 'Classificação inicial da demo (dado fictício)'
where v.is_demo and v.privacy_role is null and v.t_data_type in ('pessoal', 'sensivel')
  and v.name in ('Beta Folha S.A.', 'Pi Benefícios Ltda', 'Mi Consultoria S.A.', 'Xi Data Center S.A.', 'Épsilon Analytics Ltda');

-- 1b. Serviço em palavras de quem compra (teste de usabilidade de 24/12/2026): a lista mostra este texto,
-- e "Troca de arquivos" ou "Software on-premise" não diziam o que o fornecedor faz. O tipo de solução,
-- que escolhe os controles, não muda. Só troca o texto original da carga.
update public.vendors v
set service_category = x.novo
from (values
  ('Beta Folha S.A.', 'Integração via API', 'Cálculo da folha de pagamento'),
  ('Xi Data Center S.A.', 'Software on-premise', 'Hospedagem do sistema de folha'),
  ('Épsilon Analytics Ltda', 'Troca de arquivos', 'Análise de dados de clientes')
) as x(nome, antigo, novo)
where v.is_demo and v.name = x.nome and v.service_category = x.antigo;

-- 2. Operations (code ROPA-NNN comes from the database).
insert into public.processing_activities
  (code, name, purpose, legal_basis, area_id, data_subjects, data_categories, retention,
   international_transfer, transfer_country_codes, transfer_mechanism, transfer_countries, security_measures, status, is_demo)
select 'seed', x.name, x.purpose, x.basis, a.id, x.subjects, x.categories, x.retention,
       x.transfer, case when x.transfer then array['US'] end, case when x.transfer then 'clausulas_padrao' end, x.countries, x.measures, x.status, true
from (values
  ('Folha de pagamento (fictícia)',
   'Calcular e pagar salários, recolher encargos e cumprir obrigações trabalhistas dos colaboradores.',
   'obrigacao_legal', 'RH', '{colaboradores}'::text[], '{identificacao,financeiro,profissional}'::text[],
   '5 anos após o desligamento (prazo fictício)', false, null::text,
   'Acesso por perfil com MFA; arquivo de folha criptografado na troca com o fornecedor.', 'ativa'),
  ('Benefícios e plano de saúde (fictício)',
   'Administrar o plano de saúde e os benefícios previstos no contrato de trabalho.',
   'exercicio_direitos', 'RH', '{colaboradores}', '{identificacao,contato,saude}',
   'Enquanto durar o vínculo e mais 5 anos (prazo fictício)', false, null,
   'Dado de saúde fica só no fornecedor de benefícios; RH vê apenas a adesão.', 'ativa'),
  ('Campanhas de e-mail marketing (fictícias)',
   'Enviar ofertas a clientes e potenciais clientes que aceitaram receber comunicação.',
   'consentimento', 'Marketing', '{clientes,prospects}', '{identificacao,contato,navegacao}',
   'Até a retirada do consentimento ou 2 anos sem interação (prazo fictício)', true, 'Ferramenta de envio fictícia',
   'Descadastro em um clique; registro do aceite com data e origem.', 'ativa'),
  ('Controle de acesso físico (fictício)',
   'Autenticar, no sistema eletrônico de controle de acesso, quem entra no prédio com digital, para evitar fraude na identificação e proteger as pessoas.',
   'prevencao_fraude', 'Facilities', '{colaboradores,visitantes}', '{identificacao,biometria}',
   '6 meses para registros de entrada; digital apagada no desligamento (prazo fictício)', false, null,
   'Template biométrico, não a imagem; servidor isolado com acesso restrito.', 'ativa'),
  ('Programa jovem aprendiz (fictício)',
   'Selecionar e acompanhar aprendizes, cumprindo a cota legal de aprendizagem.',
   'obrigacao_legal', 'RH', '{candidatos,criancas}', '{identificacao,contato,profissional}',
   '2 anos após o fim do programa (prazo fictício)', false, null,
   'Consentimento do responsável legal guardado junto ao cadastro.', 'em_revisao')
) as x(name, purpose, basis, area, subjects, categories, retention, transfer, countries, measures, status)
join public.business_areas a on a.name = x.area
where not exists (select 1 from public.processing_activities p where p.is_demo and p.name = x.name);

-- 2a. Base carregada antes da migração 105: país da lista e mecanismo legal na operação de campanhas.
update public.processing_activities
set transfer_country_codes = array['US'], transfer_mechanism = 'clausulas_padrao', transfer_countries = 'Ferramenta de envio fictícia'
where is_demo and name = 'Campanhas de e-mail marketing (fictícias)' and international_transfer and transfer_country_codes is null;

-- 2b. Base carregada antes de 24/12/2026: hospedagem é serviço, não dado compartilhado. O vínculo não se
-- edita (037): encerra com motivo, e o passo 3 liga de novo com o texto certo.
update public.processing_activity_vendors l
set ended_at = now(), end_reason = 'Dado compartilhado descrito errado na carga da demo; ligado de novo.'
from public.processing_activities p
where p.id = l.activity_id and p.is_demo and l.ended_at is null and l.shared_data = 'Hospedagem do sistema de folha';

-- 3. Vendors in each operation (only classified vendors are accepted by the database).
insert into public.processing_activity_vendors (activity_id, vendor_id, shared_data)
select p.id, v.id, x.shared
from (values
  ('Folha de pagamento (fictícia)', 'Beta Folha S.A.', 'Nome, CPF fictício, salário e conta'),
  ('Folha de pagamento (fictícia)', 'Xi Data Center S.A.', 'Nome, CPF fictício e salário, no sistema de folha hospedado'),
  ('Benefícios e plano de saúde (fictício)', 'Pi Benefícios Ltda', 'Nome, dependentes e dados do plano'),
  ('Campanhas de e-mail marketing (fictícias)', 'Mi Consultoria S.A.', 'Nome e e-mail'),
  -- a Épsilon é o caso do tour do visitante (lib/demo/tour.ts)
  ('Campanhas de e-mail marketing (fictícias)', 'Épsilon Analytics Ltda', 'Nome, e-mail e histórico de compras')
) as x(activity, vendor, shared)
join public.processing_activities p on p.is_demo and p.name = x.activity
join public.vendors v on v.is_demo and v.name = x.vendor
where v.privacy_role is not null and v.privacy_role <> 'nao_trata'
on conflict (activity_id, vendor_id) where ended_at is null do nothing;

-- 074 (PRIV-01 fase 2): a operação com consentimento ganha o registro de coleta e revogação (fictício).
-- Só roda depois da 074; antes dela a coluna não existe e o bloco não faz nada.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'processing_activities' and column_name = 'consent_evidence') then
    update public.processing_activities
       set consent_evidence = 'Caixa de aceite no cadastro, com data, origem e versão do termo; descadastro em um clique em todo e-mail (fictício).'
     where is_demo and name = 'Campanhas de e-mail marketing (fictícias)' and consent_evidence is null;
  end if;
end;
$$;

commit;

-- Check: 5 operations, 5 links.
select p.code, p.name, p.has_sensitive, p.has_children, count(l.vendor_id) as fornecedores
from public.processing_activities p
left join public.processing_activity_vendors l on l.activity_id = p.id and l.ended_at is null
where p.is_demo
group by p.id
order by p.code;
