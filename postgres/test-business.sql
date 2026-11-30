\set ON_ERROR_STOP on
begin;
select set_config('app.user_id', (select id::text from app_users limit 1), true);
insert into business_profile (user_id, legal_name) values (current_setting('app.user_id')::uuid, 'Test Co');
insert into chart_of_accounts (user_id, code, name, group_type, normal_side) values
  (current_setting('app.user_id')::uuid, '111', 'Tiền mặt', 'asset', 'debit'),
  (current_setting('app.user_id')::uuid, '411', 'Vốn chủ sở hữu', 'equity', 'credit');
insert into business_vouchers (user_id, voucher_no, voucher_date, voucher_type, description)
values (current_setting('app.user_id')::uuid, 'TEST-001', current_date, 'general', 'Vốn góp thử nghiệm');
insert into business_voucher_lines (user_id, voucher_id, line_no, account_id, dc, amount)
select current_setting('app.user_id')::uuid, v.id, x.line_no, a.id, x.dc, 100000
from business_vouchers v
cross join (values (1, '111', 'debit'), (2, '411', 'credit')) x(line_no, code, dc)
join chart_of_accounts a on a.code = x.code and a.user_id = v.user_id
where v.voucher_no = 'TEST-001';
select post_business_voucher(id) from business_vouchers where voucher_no = 'TEST-001';
do $$ begin
  if (select count(*) from business_vouchers where voucher_no = 'TEST-001' and status = 'posted') <> 1 then
    raise exception 'Voucher was not posted';
  end if;
  if (select coalesce(sum(case when dc = 'debit' then amount else -amount end), 0)
      from journal_lines l join business_vouchers v on v.journal_entry_id = l.entry_id
      where v.voucher_no = 'TEST-001') <> 0 then
    raise exception 'Journal is not balanced';
  end if;
end $$;
do $$ begin
  begin
    update business_voucher_lines set amount = 1
    where voucher_id = (select id from business_vouchers where voucher_no = 'TEST-001');
    raise exception 'Posted voucher line was mutable';
  exception when raise_exception then
    if sqlerrm <> 'POSTED_VOUCHER_IMMUTABLE' then raise; end if;
  end;
end $$;
rollback;
