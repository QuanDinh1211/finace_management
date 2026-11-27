-- Show account opening balances in the GL without adding duplicate journal lines.
-- The opening asset total has an equal opening equity balance at code 421.
create or replace view public.v_gl_balances as
with opening_by_code as (
  select fa.user_id,
    case fa.account_type
      when 'cash' then '111' when 'bank' then '112' when 'e_wallet' then '113'
      when 'savings' then '114' when 'foreign_currency' then '115'
      when 'investment' then '118' else '111'
    end as code,
    sum(fa.opening_balance) as amount
  from public.financial_accounts fa
  where fa.deleted_at is null
  group by fa.user_id, 2
), opening_total as (
  select user_id, sum(amount) as amount from opening_by_code group by user_id
), ledger as (
  select jl.account_id,
    sum(case when (jl.dc = 'debit') = (coa.normal_side = 'debit')
      then jl.amount else -jl.amount end) as amount
  from public.journal_lines jl
  join public.chart_of_accounts coa on coa.id = jl.account_id
  group by jl.account_id
)
select coa.id, coa.user_id, coa.code, coa.name, coa.group_type, coa.normal_side,
  coalesce(ledger.amount, 0) +
    case when coa.code = '421' then coalesce(opening_total.amount, 0)
         else coalesce(opening_by_code.amount, 0) end as balance,
  case when coa.code = '421' then coalesce(opening_total.amount, 0)
       else coalesce(opening_by_code.amount, 0) end as opening_balance
from public.chart_of_accounts coa
left join ledger on ledger.account_id = coa.id
left join opening_by_code on opening_by_code.user_id = coa.user_id and opening_by_code.code = coa.code
left join opening_total on opening_total.user_id = coa.user_id
where coa.deleted_at is null;
