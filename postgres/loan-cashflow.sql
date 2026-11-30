begin;

create table if not exists public.loan_receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_settings(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete restrict,
  account_id uuid not null references public.financial_accounts(id) on delete restrict,
  amount numeric(20,2) not null check (amount > 0),
  receipt_date date not null,
  journal_entry_id uuid not null unique references public.journal_entries(id) on delete restrict,
  created_at timestamptz not null default now()
);
create index if not exists idx_loan_receipts_loan on public.loan_receipts(loan_id);

alter table public.loan_payments add column if not exists account_id uuid references public.financial_accounts(id) on delete restrict;
alter table public.loan_payments add column if not exists journal_entry_id uuid unique references public.journal_entries(id) on delete restrict;

create or replace function public.receive_borrowed_loan(
  p_loan_id uuid, p_account_id uuid, p_amount numeric, p_date date
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_loan public.loans;
  v_account public.financial_accounts;
  v_cash_gl uuid;
  v_debt_gl uuid;
  v_received numeric(20,2);
  v_entry uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_loan from loans where id = p_loan_id and user_id = v_user and direction = 'borrowed' and deleted_at is null for update;
  if not found then raise exception 'BORROWED_LOAN_NOT_FOUND'; end if;
  select * into v_account from financial_accounts where id = p_account_id and user_id = v_user and deleted_at is null and is_active;
  if not found or v_account.currency <> 'VND' then raise exception 'VND_ACCOUNT_REQUIRED'; end if;
  if p_amount is null or p_amount <= 0 or p_date is null then raise exception 'INVALID_RECEIPT'; end if;
  select coalesce(sum(amount), 0) into v_received from loan_receipts where loan_id = p_loan_id;
  if v_received + p_amount > v_loan.principal then raise exception 'EXCEEDS_LOAN_PRINCIPAL'; end if;
  select id into v_cash_gl from chart_of_accounts where user_id = v_user and is_active and deleted_at is null and code = case v_account.account_type
    when 'cash' then '111' when 'bank' then '112' when 'e_wallet' then '113' when 'savings' then '114'
    when 'foreign_currency' then '115' when 'investment' then '118' else '111' end;
  select id into v_debt_gl from chart_of_accounts where user_id = v_user and code = '312' and is_active and deleted_at is null;
  if v_cash_gl is null or v_debt_gl is null then raise exception 'GL_ACCOUNT_NOT_FOUND'; end if;
  v_entry := post_journal_entry(p_date, 'Nhận tiền vay: ' || v_loan.name, null, jsonb_build_array(
    jsonb_build_object('account_id', v_cash_gl, 'dc', 'debit', 'amount', p_amount),
    jsonb_build_object('account_id', v_debt_gl, 'dc', 'credit', 'amount', p_amount)
  ));
  insert into loan_receipts(user_id, loan_id, account_id, amount, receipt_date, journal_entry_id)
  values (v_user, p_loan_id, p_account_id, p_amount, p_date, v_entry);
  return v_entry;
end;
$$;

create or replace function public.record_loan_payment(
  p_loan_id uuid, p_account_id uuid, p_principal numeric, p_interest numeric,
  p_date date, p_payment_id uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_loan public.loans;
  v_account public.financial_accounts;
  v_existing public.loan_payments;
  v_cash_gl uuid;
  v_principal_gl uuid;
  v_interest_gl uuid;
  v_limit numeric(20,2);
  v_paid numeric(20,2);
  v_entry uuid;
  v_transaction uuid;
  v_lines jsonb;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_loan from loans where id = p_loan_id and user_id = v_user and deleted_at is null for update;
  if not found then raise exception 'LOAN_NOT_FOUND'; end if;
  select * into v_account from financial_accounts where id = p_account_id and user_id = v_user and deleted_at is null and is_active;
  if not found or v_account.currency <> 'VND' then raise exception 'VND_ACCOUNT_REQUIRED'; end if;
  if p_principal is null or p_interest is null or p_principal < 0 or p_interest < 0 or p_principal + p_interest <= 0 or p_date is null then
    raise exception 'INVALID_PAYMENT';
  end if;
  if p_payment_id is not null then
    select * into v_existing from loan_payments where id = p_payment_id and loan_id = p_loan_id and user_id = v_user for update;
    if not found or v_existing.journal_entry_id is not null then raise exception 'PAYMENT_ALREADY_POSTED_OR_NOT_FOUND'; end if;
    if v_existing.principal_amt <> p_principal or v_existing.interest_amt <> p_interest or v_existing.payment_date <> p_date then
      raise exception 'PAYMENT_DETAILS_CHANGED';
    end if;
  end if;
  select coalesce(sum(principal_amt), 0) into v_paid from loan_payments
    where loan_id = p_loan_id and (p_payment_id is null or id <> p_payment_id);
  if v_loan.direction = 'borrowed' then
    select coalesce(sum(amount), 0) into v_limit from loan_receipts where loan_id = p_loan_id;
  else
    select coalesce(sum(amount), 0) into v_limit from loan_disbursements where loan_id = p_loan_id;
  end if;
  if v_paid + p_principal > v_loan.principal or v_paid + p_principal > v_limit then
    raise exception 'PRINCIPAL_EXCEEDS_FUNDED_AMOUNT';
  end if;
  select id into v_cash_gl from chart_of_accounts where user_id = v_user and is_active and deleted_at is null and code = case v_account.account_type
    when 'cash' then '111' when 'bank' then '112' when 'e_wallet' then '113' when 'savings' then '114'
    when 'foreign_currency' then '115' when 'investment' then '118' else '111' end;
  select id into v_principal_gl from chart_of_accounts where user_id = v_user and code = case when v_loan.direction = 'borrowed' then '312' else '121' end and is_active and deleted_at is null;
  select id into v_interest_gl from chart_of_accounts where user_id = v_user and code = case when v_loan.direction = 'borrowed' then '618' else '515' end and is_active and deleted_at is null;
  if v_cash_gl is null or v_principal_gl is null or (p_interest > 0 and v_interest_gl is null) then raise exception 'GL_ACCOUNT_NOT_FOUND'; end if;
  if v_loan.direction = 'borrowed' then
    v_lines := jsonb_build_array(jsonb_build_object('account_id', v_cash_gl, 'dc', 'credit', 'amount', p_principal + p_interest));
    if p_principal > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account_id', v_principal_gl, 'dc', 'debit', 'amount', p_principal)); end if;
    if p_interest > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account_id', v_interest_gl, 'dc', 'debit', 'amount', p_interest)); end if;
  else
    v_lines := jsonb_build_array(jsonb_build_object('account_id', v_cash_gl, 'dc', 'debit', 'amount', p_principal + p_interest));
    if p_principal > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account_id', v_principal_gl, 'dc', 'credit', 'amount', p_principal)); end if;
    if p_interest > 0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account_id', v_interest_gl, 'dc', 'credit', 'amount', p_interest)); end if;
  end if;
  insert into transactions(user_id, code, txn_date, posting_date, txn_type,
    source_account_id, target_account_id, amount, currency, counterparty, description, status)
  values (v_user, 'LOANPAY-' || replace(gen_random_uuid()::text, '-', ''), p_date, p_date, 'adjustment',
    case when v_loan.direction = 'borrowed' then p_account_id end,
    case when v_loan.direction = 'lent' then p_account_id end,
    p_principal + p_interest, 'VND', v_loan.name,
    case when v_loan.direction = 'borrowed' then 'Trả nợ vay: ' else 'Thu nợ cho vay: ' end || v_loan.name,
    'posted') returning id into v_transaction;
  v_entry := post_journal_entry(p_date, 'Thanh toán công nợ: ' || v_loan.name, v_transaction, v_lines);
  if p_payment_id is null then
    insert into loan_payments(user_id, loan_id, account_id, journal_entry_id, payment_date, principal_amt, interest_amt)
    values (v_user, p_loan_id, p_account_id, v_entry, p_date, p_principal, p_interest);
  else
    update loan_payments set account_id = p_account_id, journal_entry_id = v_entry where id = p_payment_id;
  end if;
  return v_entry;
end;
$$;

create or replace view public.v_account_balances as
select fa.id, fa.user_id,
  fa.opening_balance + coalesce(gl.movement, 0) - coalesce(disb.amount, 0)
    + coalesce(receipts.amount, 0) + coalesce(payments.amount, 0) as balance
from financial_accounts fa
left join lateral (
  select sum(case when jl.dc = 'debit' then jl.amount else -jl.amount end) as movement
  from chart_of_accounts ca join journal_lines jl on jl.account_id = ca.id
  where ca.user_id = fa.user_id and ca.deleted_at is null
    and ca.code = case fa.account_type when 'cash' then '111' when 'bank' then '112'
      when 'e_wallet' then '113' when 'savings' then '114' when 'foreign_currency' then '115'
      when 'investment' then '118' else '111' end
    and not exists (select 1 from loan_disbursements d where d.journal_entry_id = jl.entry_id)
    and not exists (select 1 from loan_receipts r where r.journal_entry_id = jl.entry_id)
    and not exists (select 1 from loan_payments p where p.journal_entry_id = jl.entry_id)
) gl on true
left join lateral (select sum(amount) as amount from loan_disbursements where account_id = fa.id) disb on true
left join lateral (select sum(amount) as amount from loan_receipts where account_id = fa.id) receipts on true
left join lateral (
  select sum(case when l.direction = 'lent' then p.principal_amt + p.interest_amt
                  else -(p.principal_amt + p.interest_amt) end) as amount
  from loan_payments p join loans l on l.id = p.loan_id
  where p.account_id = fa.id and p.journal_entry_id is not null
) payments on true
where fa.deleted_at is null;

commit;
