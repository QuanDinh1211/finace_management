\set ON_ERROR_STOP on
begin;
select set_config('app.user_id', (select id::text from app_users limit 1), true);
do $$
declare
  v_user uuid := current_setting('app.user_id')::uuid;
  v_account uuid;
  v_loan uuid;
  v_entry uuid;
  v_transaction uuid;
  v_before numeric;
  v_after numeric;
begin
  select id into v_account from financial_accounts
    where user_id = v_user and currency = 'VND' and is_active and deleted_at is null limit 1;
  if v_account is null then raise exception 'Test requires an active VND account'; end if;
  select balance into v_before from v_account_balances where id = v_account;
  insert into loans(user_id, name, direction, counterparty, principal, start_date)
    values (v_user, 'Kiểm thử trả nợ', 'borrowed', 'Đối tượng kiểm thử', 20000, current_date)
    returning id into v_loan;
  perform receive_borrowed_loan(v_loan, v_account, 20000, current_date);
  v_entry := record_loan_payment(v_loan, v_account, 10000, 0, current_date, null);
  select transaction_id into v_transaction from journal_entries where id = v_entry;
  if v_transaction is null then raise exception 'Payment journal has no transaction'; end if;
  if not exists (select 1 from transactions where id = v_transaction and code like 'LOANPAY-%'
      and source_account_id = v_account and amount = 10000) then
    raise exception 'Borrowed loan payment transaction is missing';
  end if;
  if (select count(*) from journal_lines where entry_id = v_entry) <> 2 then
    raise exception 'Payment journal has wrong number of lines';
  end if;
  select balance into v_after from v_account_balances where id = v_account;
  if v_after <> v_before + 10000 then
    raise exception 'Account balance changed by %, expected 10000', v_after - v_before;
  end if;
end $$;
rollback;
