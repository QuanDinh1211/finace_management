-- Business accounting extension for a separate database. Apply after schema.sql.
begin;

create table if not exists public.business_profile (
  user_id uuid primary key references public.user_settings(id) on delete cascade,
  legal_name text not null,
  tax_code text,
  address text,
  fiscal_year_start_month int not null default 1 check (fiscal_year_start_month between 1 and 12),
  accounting_regime text not null default 'TT133' check (accounting_regime = 'TT133'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_counterparties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_settings(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('customer','supplier','both')),
  tax_code text,
  address text,
  phone text,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.business_vouchers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_settings(id) on delete cascade,
  voucher_no text not null,
  voucher_date date not null,
  voucher_type text not null check (voucher_type in ('receipt','payment','purchase','sale','general')),
  description text not null,
  counterparty_id uuid references public.business_counterparties(id) on delete restrict,
  reference_no text,
  status text not null default 'draft' check (status in ('draft','posted')),
  journal_entry_id uuid unique references public.journal_entries(id) on delete restrict,
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  unique (user_id, voucher_no),
  constraint business_voucher_posted_link check ((status = 'posted') = (journal_entry_id is not null))
);
create index if not exists idx_business_vouchers_date on public.business_vouchers(user_id, voucher_date desc);

create table if not exists public.business_voucher_lines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.user_settings(id) on delete cascade,
  voucher_id uuid not null references public.business_vouchers(id) on delete cascade,
  line_no int not null check (line_no > 0),
  account_id uuid not null references public.chart_of_accounts(id) on delete restrict,
  dc text not null check (dc in ('debit','credit')),
  amount numeric(20,2) not null check (amount > 0),
  description text,
  unique (voucher_id, line_no)
);

create or replace function public.post_business_voucher(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_voucher business_vouchers;
  v_journal uuid;
  v_debit numeric(20,2);
  v_credit numeric(20,2);
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_voucher from business_vouchers
    where id = p_id and user_id = v_user for update;
  if not found then raise exception 'VOUCHER_NOT_FOUND'; end if;
  if v_voucher.status <> 'draft' then raise exception 'VOUCHER_ALREADY_POSTED'; end if;
  if not exists (select 1 from business_profile where user_id = v_user) then
    raise exception 'BUSINESS_PROFILE_REQUIRED';
  end if;
  select coalesce(sum(amount) filter (where dc = 'debit'), 0),
         coalesce(sum(amount) filter (where dc = 'credit'), 0)
    into v_debit, v_credit from business_voucher_lines
    where voucher_id = p_id and user_id = v_user;
  if v_debit <= 0 or v_debit <> v_credit then
    raise exception 'VOUCHER_UNBALANCED:debit=%,credit=%', v_debit, v_credit;
  end if;
  if v_voucher.counterparty_id is null and exists (
    select 1 from business_voucher_lines l
    join chart_of_accounts a on a.id = l.account_id
    where l.voucher_id = p_id and l.user_id = v_user and a.code in ('131', '331')
  ) then raise exception 'COUNTERPARTY_REQUIRED_FOR_RECEIVABLE_PAYABLE'; end if;
  v_journal := post_journal_entry(v_voucher.voucher_date, v_voucher.description, null,
    (select jsonb_agg(jsonb_build_object('account_id', account_id,
        'dc', dc, 'amount', amount, 'description', description) order by line_no)
     from business_voucher_lines where voucher_id = p_id and user_id = v_user));
  update business_vouchers set status = 'posted', journal_entry_id = v_journal,
    posted_at = now() where id = p_id;
  insert into audit_logs (user_id, action, entity_type, entity_id, detail)
  values (v_user, 'post', 'business_voucher', p_id,
    jsonb_build_object('voucher_no', v_voucher.voucher_no, 'journal_entry_id', v_journal));
  return v_journal;
end;
$$;

create or replace function public.guard_posted_business_voucher()
returns trigger language plpgsql as $$
begin
  if tg_table_name = 'business_voucher_lines' then
    if exists (select 1 from business_vouchers where id = case when tg_op = 'INSERT' then new.voucher_id else old.voucher_id end
               and status = 'posted') then raise exception 'POSTED_VOUCHER_IMMUTABLE'; end if;
    if tg_op = 'UPDATE' and exists (select 1 from business_vouchers where id = new.voucher_id and status = 'posted') then
      raise exception 'POSTED_VOUCHER_IMMUTABLE';
    end if;
  elsif tg_op = 'DELETE' or old.status = 'posted' then
    raise exception 'POSTED_VOUCHER_IMMUTABLE';
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists guard_business_voucher on business_vouchers;
create trigger guard_business_voucher before update or delete on business_vouchers
  for each row execute function guard_posted_business_voucher();
drop trigger if exists guard_business_voucher_lines on business_voucher_lines;
create trigger guard_business_voucher_lines before insert or update or delete on business_voucher_lines
  for each row execute function guard_posted_business_voucher();

commit;
