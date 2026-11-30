-- Standalone PostgreSQL schema. Run once on an empty database.
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.app_sessions (
  token_hash text primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists idx_app_sessions_expiry on public.app_sessions(expires_at);


create extension if not exists "pgcrypto";

-- ============ currencies (shared catalog) ============
create table if not exists public.currencies (
  code        text primary key,
  name        text not null,
  symbol      text not null,
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);




insert into public.currencies (code, name, symbol, is_default) values
  ('VND', 'Việt Nam Đồng', '₫', true),
  ('USD', 'US Dollar', '$', false),
  ('EUR', 'Euro', '€', false),
  ('JPY', 'Japanese Yen', '¥', false),
  ('SGD', 'Singapore Dollar', 'S$', false),
  ('CNY', 'Chinese Yuan', '¥', false),
  ('KRW', 'Korean Won', '₩', false),
  ('THB', 'Thai Baht', '฿', false)
on conflict (code) do nothing;

-- ============ user_settings ============
create table if not exists public.user_settings (
  id             uuid primary key default nullif(current_setting('app.user_id', true), '')::uuid references public.app_users(id) on delete cascade,
  display_name   text,
  locale         text not null default 'vi-VN',
  timezone       text not null default 'Asia/Ho_Chi_Minh',
  base_currency  text not null default 'VND' references public.currencies(code),
  theme          text not null default 'system' check (theme in ('light','dark','system')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ============ financial_accounts ============
create table if not exists public.financial_accounts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name             text not null,
  account_type     text not null check (account_type in ('cash','bank','e_wallet','savings','foreign_currency','investment','other')),
  institution      text,
  account_number   text,
  currency         text not null default 'VND' references public.currencies(code),
  opening_balance  numeric(20,2) not null default 0 check (opening_balance >= 0),
  opened_date      date not null default current_date,
  is_active        boolean not null default true,
  is_archived      boolean not null default false,
  note             text,
  deleted_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint financial_accounts_user_name_unique unique (user_id, name)
);

create index if not exists idx_financial_accounts_user on public.financial_accounts(user_id) where deleted_at is null;

-- ============ transaction_categories ============
create table if not exists public.transaction_categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name        text not null,
  direction   text not null check (direction in ('income','expense','transfer','adjustment','investment')),
  color       text not null default '#0ea5e9',
  icon        text,
  is_system   boolean not null default false,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint transaction_categories_user_name_dir_unique unique (user_id, name, direction)
);

create index if not exists idx_tx_categories_user_dir on public.transaction_categories(user_id, direction) where deleted_at is null;

-- ============ chart_of_accounts ============
create table if not exists public.chart_of_accounts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  code        text not null,
  name        text not null,
  group_type  text not null check (group_type in ('asset','liability','equity','income','expense')),
  normal_side text not null check (normal_side in ('debit','credit')),
  is_leaf     boolean not null default true,
  is_active   boolean not null default true,
  is_system   boolean not null default false,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint chart_of_accounts_user_code_unique unique (user_id, code)
);

create index if not exists idx_coa_user_group on public.chart_of_accounts(user_id, group_type) where deleted_at is null;

-- ============ transactions ============
create table if not exists public.transactions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  code              text not null,
  txn_date          date not null,
  posting_date      date not null,
  txn_type          text not null check (txn_type in ('income','expense','transfer','adjustment','investment')),
  source_account_id uuid references public.financial_accounts(id) on delete restrict,
  target_account_id uuid references public.financial_accounts(id) on delete restrict,
  category_id       uuid references public.transaction_categories(id) on delete restrict,
  amount            numeric(20,2) not null check (amount > 0),
  currency          text not null default 'VND' references public.currencies(code),
  counterparty      text,
  description       text not null,
  note              text,
  status            text not null default 'posted' check (status in ('draft','posted','voided','reversed')),
  reversed_by_txn   uuid references public.transactions(id),
  recurring_id      uuid,
  deleted_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_tx_user_date on public.transactions(user_id, posting_date) where deleted_at is null;
create index if not exists idx_tx_user_type on public.transactions(user_id, txn_type) where deleted_at is null;
create index if not exists idx_tx_source_account on public.transactions(source_account_id);
create index if not exists idx_tx_target_account on public.transactions(target_account_id);
create index if not exists idx_tx_category on public.transactions(category_id);

-- ============ journal_entries ============
create table if not exists public.journal_entries (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  entry_no         text not null,
  entry_date       date not null,
  description      text not null,
  transaction_id   uuid references public.transactions(id) on delete set null,
  status           text not null default 'posted' check (status in ('draft','posted','reversed')),
  reversed_by_entry uuid references public.journal_entries(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint journal_entries_user_no_unique unique (user_id, entry_no)
);

create index if not exists idx_journal_entries_user_date on public.journal_entries(user_id, entry_date);
create index if not exists idx_journal_entries_tx on public.journal_entries(transaction_id);

-- ============ journal_lines ============
create table if not exists public.journal_lines (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  entry_id    uuid not null references public.journal_entries(id) on delete cascade,
  line_no     int not null,
  account_id  uuid not null references public.chart_of_accounts(id) on delete restrict,
  dc          text not null check (dc in ('debit','credit')),
  amount      numeric(20,2) not null check (amount > 0),
  description text,
  created_at  timestamptz not null default now()
);

create index if not exists idx_journal_lines_entry on public.journal_lines(entry_id);
create index if not exists idx_journal_lines_account on public.journal_lines(account_id);
create index if not exists idx_journal_lines_user_account on public.journal_lines(user_id, account_id);

-- ============ assets ============
create table if not exists public.assets (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name                text not null,
  asset_type          text not null check (asset_type in ('real_estate','vehicle_car','vehicle_bike','gold','stock','deposit','other')),
  purchase_date       date not null,
  purchase_value      numeric(20,2) not null check (purchase_value >= 0),
  current_value       numeric(20,2) not null check (current_value >= 0),
  linked_account_id   uuid references public.financial_accounts(id) on delete set null,
  valuation_method    text not null default 'manual' check (valuation_method in ('manual','market','depreciation','gold_rate','stock_rate')),
  asset_condition     text not null default 'good' check (asset_condition in ('new','good','fair','poor')),
  note                text,
  deleted_at          timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists idx_assets_user_type on public.assets(user_id, asset_type) where deleted_at is null;

create table if not exists public.asset_valuations (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  asset_id       uuid not null references public.assets(id) on delete cascade,
  valuation_date date not null,
  value          numeric(20,2) not null check (value >= 0),
  method         text not null default 'manual' check (method in ('manual','market','depreciation','gold_rate','stock_rate')),
  note           text,
  created_at     timestamptz not null default now()
);

create index if not exists idx_asset_valuations_asset on public.asset_valuations(asset_id, valuation_date desc);

-- ============ loans ============
create table if not exists public.loans (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name             text not null,
  direction        text not null check (direction in ('borrowed','lent')),
  counterparty     text not null,
  principal        numeric(20,2) not null check (principal > 0),
  interest_rate    numeric(8,4) not null default 0,
  rate_period      text not null default 'yearly' check (rate_period in ('monthly','yearly')),
  start_date       date not null,
  maturity_date    date,
  repayment_method text not null default 'lump_sum' check (repayment_method in ('lump_sum','equal_installments','equal_principal','interest_only')),
  payment_interval text not null default 'monthly' check (payment_interval in ('weekly','monthly','quarterly','yearly','on_demand')),
  status           text not null default 'active' check (status in ('active','settled','defaulted')),
  note             text,
  deleted_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists idx_loans_user_status on public.loans(user_id, status) where deleted_at is null;

create table if not exists public.loan_payments (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  loan_id        uuid not null references public.loans(id) on delete cascade,
  payment_date   date not null,
  due_date       date,
  principal_amt  numeric(20,2) not null default 0 check (principal_amt >= 0),
  interest_amt   numeric(20,2) not null default 0 check (interest_amt >= 0),
  description    text,
  created_at     timestamptz not null default now()
);

create index if not exists idx_loan_payments_loan on public.loan_payments(loan_id, payment_date);

-- ============ investments ============
create table if not exists public.investments (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name            text not null,
  investment_type text not null check (investment_type in ('stock','gold','real_estate','deposit','fund','crypto','other')),
  currency        text not null default 'VND' references public.currencies(code),
  current_price   numeric(20,4),
  note            text,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_investments_user_type on public.investments(user_id, investment_type) where deleted_at is null;

create table if not exists public.investment_transactions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  investment_id   uuid not null references public.investments(id) on delete cascade,
  txn_type        text not null check (txn_type in ('buy','sell')),
  txn_date        date not null,
  quantity        numeric(20,4) not null check (quantity > 0),
  price           numeric(20,4) not null check (price >= 0),
  fee             numeric(20,2) not null default 0 check (fee >= 0),
  account_id      uuid references public.financial_accounts(id) on delete set null,
  created_at      timestamptz not null default now()
);

create index if not exists idx_inv_tx_investment on public.investment_transactions(investment_id, txn_date);

-- ============ budgets ============
create table if not exists public.budgets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name        text not null,
  period_type text not null check (period_type in ('monthly','yearly')),
  start_date  date not null,
  end_date    date not null,
  total_amount numeric(20,2) not null default 0 check (total_amount >= 0),
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_budgets_user_period on public.budgets(user_id, start_date, end_date) where deleted_at is null;

create table if not exists public.budget_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  budget_id   uuid not null references public.budgets(id) on delete cascade,
  category_id uuid not null references public.transaction_categories(id) on delete restrict,
  amount      numeric(20,2) not null check (amount >= 0),
  created_at  timestamptz not null default now()
);

create index if not exists idx_budget_items_budget on public.budget_items(budget_id);

-- ============ financial_goals ============
create table if not exists public.financial_goals (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name            text not null,
  goal_type       text not null default 'saving' check (goal_type in ('house','car','saving','emergency_fund','investment','other')),
  target_amount   numeric(20,2) not null check (target_amount > 0),
  target_account_id uuid references public.financial_accounts(id) on delete set null,
  start_date      date not null default current_date,
  target_date     date,
  recurring_amount numeric(20,2),
  recurring_interval text check (recurring_interval in ('weekly','monthly','quarterly','yearly')),
  status          text not null default 'active' check (status in ('active','achieved','abandoned')),
  note            text,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_goals_user_status on public.financial_goals(user_id, status) where deleted_at is null;

create table if not exists public.goal_contributions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  goal_id     uuid not null references public.financial_goals(id) on delete cascade,
  contribution_date date not null default current_date,
  amount      numeric(20,2) not null check (amount > 0),
  note        text,
  created_at  timestamptz not null default now()
);

create index if not exists idx_goal_contrib_goal on public.goal_contributions(goal_id, contribution_date desc);

-- ============ documents ============
create table if not exists public.documents (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  file_name   text not null,
  file_url    text not null,
  file_size   bigint,
  mime_type   text,
  doc_type    text not null default 'other' check (doc_type in ('receipt','invoice','contract','statement','other')),
  transaction_id uuid references public.transactions(id) on delete set null,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_documents_user on public.documents(user_id) where deleted_at is null;
create index if not exists idx_documents_tx on public.documents(transaction_id);

-- ============ recurring_transactions ============
create table if not exists public.recurring_transactions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  name            text not null,
  txn_type        text not null check (txn_type in ('income','expense','transfer','adjustment','investment')),
  account_id      uuid references public.financial_accounts(id) on delete restrict,
  target_account_id uuid references public.financial_accounts(id) on delete restrict,
  category_id     uuid references public.transaction_categories(id) on delete restrict,
  amount          numeric(20,2) not null check (amount > 0),
  interval        text not null check (interval in ('weekly','monthly','quarterly','yearly')),
  interval_count  int not null default 1 check (interval_count > 0),
  next_run_date   date not null,
  end_date        date,
  is_active       boolean not null default true,
  last_run_date   date,
  description     text,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists idx_recurring_user_next on public.recurring_transactions(user_id, next_run_date) where deleted_at is null and is_active;

-- ============ financial_periods ============
create table if not exists public.financial_periods (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  period_type  text not null check (period_type in ('month','year')),
  period_key   text not null,
  is_closed    boolean not null default false,
  closed_at    timestamptz,
  closed_note  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint financial_periods_user_key_unique unique (user_id, period_type, period_key)
);

-- ============ audit_logs ============
create table if not exists public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  action      text not null,
  entity_type text not null,
  entity_id   uuid,
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists idx_audit_user_time on public.audit_logs(user_id, created_at desc);

-- ============ reconciliation_records ============
create table if not exists public.reconciliation_records (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  account_id        uuid not null references public.financial_accounts(id) on delete cascade,
  statement_date    date not null,
  statement_balance numeric(20,2) not null,
  book_balance      numeric(20,2) not null,
  difference        numeric(20,2) not null,
  is_resolved       boolean not null default false,
  note              text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists idx_reconciliations_account on public.reconciliation_records(account_id, statement_date desc);

-- ============ updated_at trigger ============
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'user_settings','financial_accounts','transaction_categories','chart_of_accounts',
    'transactions','journal_entries','assets','loans','investments','budgets',
    'financial_goals','documents','recurring_transactions','financial_periods',
    'reconciliation_records'
  ] loop
    execute format('drop trigger if exists trg_set_updated_at on public.%I', t);
    execute format('create trigger trg_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end;
$$;



create or replace function public.post_journal_entry(
  p_entry_date date,
  p_description text,
  p_transaction_id uuid,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_entry_id uuid;
  v_seq bigint;
  v_entry_no text;
  v_debit numeric(20,2) := 0;
  v_credit numeric(20,2) := 0;
  v_line jsonb;
  v_line_no int := 0;
  v_account_id uuid;
  v_dc text;
  v_amount numeric(20,2);
  v_period_key text;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if p_lines is null or jsonb_array_length(p_lines) < 2 then
    raise exception 'JOURNAL_REQUIRES_AT_LEAST_TWO_LINES';
  end if;

  -- period lock
  v_period_key := to_char(p_entry_date, 'YYYY-MM');
  if exists (
    select 1 from financial_periods
    where user_id = v_user and period_type = 'month' and period_key = v_period_key and is_closed
  ) then
    raise exception 'PERIOD_CLOSED:%', v_period_key;
  end if;

  -- validate lines, sum debits and credits, verify account ownership
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_line_no := v_line_no + 1;
    v_account_id := (v_line->>'account_id')::uuid;
    v_dc := v_line->>'dc';
    v_amount := (v_line->>'amount')::numeric;

    if v_dc not in ('debit','credit') then
      raise exception 'INVALID_DC_SIDE:%', v_dc;
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'INVALID_LINE_AMOUNT:%', v_line_no;
    end if;
    if not exists (
      select 1 from chart_of_accounts
      where id = v_account_id and user_id = v_user and is_active and deleted_at is null
    ) then
      raise exception 'ACCOUNT_NOT_FOUND:%', v_line_no;
    end if;

    if v_dc = 'debit' then
      v_debit := v_debit + v_amount;
    else
      v_credit := v_credit + v_amount;
    end if;
  end loop;

  -- the core double-entry invariant: total debit must equal total credit
  if v_debit <> v_credit then
    raise exception 'JOURNAL_UNBALANCED:debit=%,credit=%', v_debit, v_credit;
  end if;

  -- generate a sequential entry number
  select coalesce(max(nullif(split_part(entry_no, '-', 3), '')::bigint), 0) + 1
    into v_seq
    from journal_entries
    where user_id = v_user and entry_no like 'JE-%';
  v_entry_no := 'JE-' || to_char(p_entry_date, 'YYYY') || '-' || lpad(v_seq::text, 6, '0');

  insert into journal_entries (user_id, entry_no, entry_date, description, transaction_id, status)
  values (v_user, v_entry_no, p_entry_date, p_description, p_transaction_id, 'posted')
  returning id into v_entry_id;

  v_line_no := 0;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_line_no := v_line_no + 1;
    insert into journal_lines (user_id, entry_id, line_no, account_id, dc, amount, description)
    values (
      v_user, v_entry_id, v_line_no,
      (v_line->>'account_id')::uuid,
      v_line->>'dc',
      (v_line->>'amount')::numeric,
      v_line->>'description'
    );
  end loop;

  insert into audit_logs (user_id, action, entity_type, entity_id, detail)
  values (v_user, 'post', 'journal_entry', v_entry_id,
    jsonb_build_object('entry_no', v_entry_no, 'debit', v_debit, 'lines', v_line_no));

  return v_entry_id;
end;
$$;

create or replace function public.reverse_journal_entry(p_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_original journal_entries;
  v_new_id uuid;
  v_seq bigint;
  v_entry_no text;
begin
  if v_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  select * into v_original from journal_entries
  where id = p_entry_id and user_id = v_user;
  if not found then
    raise exception 'ENTRY_NOT_FOUND';
  end if;
  if v_original.status <> 'posted' then
    raise exception 'ENTRY_NOT_REVERSIBLE:%', v_original.status;
  end if;

  select coalesce(max(nullif(split_part(entry_no, '-', 3), '')::bigint), 0) + 1
    into v_seq
    from journal_entries
    where user_id = v_user and entry_no like 'JE-%';
  v_entry_no := 'JE-' || to_char(current_date, 'YYYY') || '-' || lpad(v_seq::text, 6, '0');

  insert into journal_entries (user_id, entry_no, entry_date, description, transaction_id, status, reversed_by_entry)
  values (v_user, v_entry_no, current_date, 'Đảo bút toán: ' || v_original.entry_no || ' - ' || v_original.description, v_original.transaction_id, 'posted', v_original.id)
  returning id into v_new_id;

  insert into journal_lines (user_id, entry_id, line_no, account_id, dc, amount, description)
  select user_id, v_new_id, line_no, account_id,
         case dc when 'debit' then 'credit' else 'debit' end, amount, description
  from journal_lines
  where entry_id = v_original.id;

  update journal_entries
  set status = 'reversed'
  where id = v_original.id and user_id = v_user;

  insert into audit_logs (user_id, action, entity_type, entity_id, detail)
  values (v_user, 'reverse', 'journal_entry', v_new_id,
    jsonb_build_object('reversed_entry_no', v_original.entry_no, 'new_entry_no', v_entry_no));

  return v_new_id;
end;
$$;



create or replace function public.initialize_user_finance(p_user uuid default nullif(current_setting('app.user_id', true), '')::uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  insert into chart_of_accounts (user_id, code, name, group_type, normal_side, is_system) values
    (p_user,'111','Tiền mặt','asset','debit',true),
    (p_user,'112','Tiền gửi ngân hàng','asset','debit',true),
    (p_user,'113','Ví điện tử','asset','debit',true),
    (p_user,'114','Tiền gửi tiết kiệm','asset','debit',true),
    (p_user,'115','Ngoại tệ','asset','debit',true),
    (p_user,'118','Tiền đầu tư','asset','debit',true),
    (p_user,'121','Phải thu - cho vay','asset','debit',true),
    (p_user,'211','Bất động sản','asset','debit',true),
    (p_user,'212','Ô tô','asset','debit',true),
    (p_user,'213','Xe máy','asset','debit',true),
    (p_user,'214','Vàng','asset','debit',true),
    (p_user,'215','Tài sản khác','asset','debit',true),
    (p_user,'311','Vay ngân hàng','liability','credit',true),
    (p_user,'312','Vay cá nhân','liability','credit',true),
    (p_user,'313','Phải trả - nợ người khác','liability','credit',true),
    (p_user,'314','Thẻ tín dụng','liability','credit',true),
    (p_user,'421','Vốn chủ sở hữu','equity','credit',true),
    (p_user,'422','Lợi nhuận chưa phân phối','equity','credit',true),
    (p_user,'511','Thu nhập lương','income','credit',true),
    (p_user,'512','Thu nhập kinh doanh','income','credit',true),
    (p_user,'513','Thu nhập đầu tư','income','credit',true),
    (p_user,'514','Thu nhập lãi gửi','income','credit',true),
    (p_user,'515','Thu nhập khác','income','credit',true),
    (p_user,'611','Chi phí ăn uống','expense','debit',true),
    (p_user,'612','Chi phí sinh hoạt','expense','debit',true),
    (p_user,'613','Chi phí đi lại','expense','debit',true),
    (p_user,'614','Chi phí mua sắm','expense','debit',true),
    (p_user,'615','Chi phí giáo dục','expense','debit',true),
    (p_user,'616','Chi phí giải trí','expense','debit',true),
    (p_user,'617','Chi phí y tế','expense','debit',true),
    (p_user,'618','Chi phí lãi vay','expense','debit',true),
    (p_user,'619','Chi phí khác','expense','debit',true)
  on conflict (user_id, code) do nothing;

  insert into transaction_categories (user_id, name, direction, is_system, color) values
    (p_user,'Lương','income',true,'#16a34a'),
    (p_user,'Thưởng','income',true,'#22c55e'),
    (p_user,'Kinh doanh','income',true,'#0ea5e9'),
    (p_user,'Lãi đầu tư','income',true,'#14b8a6'),
    (p_user,'Lãi gửi','income',true,'#0d9488'),
    (p_user,'Thu nhập khác','income',true,'#84cc16'),
    (p_user,'Ăn uống','expense',true,'#f97316'),
    (p_user,'Sinh hoạt','expense',true,'#eab308'),
    (p_user,'Đi lại','expense',true,'#06b6d4'),
    (p_user,'Mua sắm','expense',true,'#ef4444'),
    (p_user,'Giáo dục','expense',true,'#3b82f6'),
    (p_user,'Giải trí','expense',true,'#a855f7'),
    (p_user,'Y tế','expense',true,'#ec4899'),
    (p_user,'Lãi vay','expense',true,'#f43f5e'),
    (p_user,'Chi phí khác','expense',true,'#78716c')
  on conflict (user_id, name, direction) do nothing;
end;
$$;



create or replace view public.v_account_balances
 as
select
  fa.id,
  fa.user_id,
  fa.opening_balance + coalesce(sum(
    case when jl.dc = 'debit' then jl.amount else -jl.amount end
  ), 0) as balance
from public.financial_accounts fa
left join public.chart_of_accounts ca
  on ca.user_id = fa.user_id
  and ca.deleted_at is null
  and ca.code = case fa.account_type
    when 'cash' then '111'
    when 'bank' then '112'
    when 'e_wallet' then '113'
    when 'savings' then '114'
    when 'foreign_currency' then '115'
    when 'investment' then '118'
    else '111'
  end
left join public.journal_lines jl on jl.account_id = ca.id
where fa.deleted_at is null
group by fa.id, fa.user_id, fa.opening_balance;

create or replace view public.v_gl_balances
 as
select
  coa.id,
  coa.user_id,
  coa.code,
  coa.name,
  coa.group_type,
  coa.normal_side,
  coalesce(sum(
    case when (jl.dc = 'debit') = (coa.normal_side = 'debit')
      then jl.amount else -jl.amount end
  ), 0) as balance
from public.chart_of_accounts coa
left join public.journal_lines jl on jl.account_id = coa.id
where coa.deleted_at is null
group by coa.id, coa.user_id, coa.code, coa.name, coa.group_type, coa.normal_side;

create or replace view public.v_monthly_flow
 as
select
  je.user_id,
  to_char(je.entry_date, 'YYYY-MM') as month,
  coalesce(sum(case when coa.group_type = 'income' and jl.dc = 'credit' then jl.amount else 0 end), 0) as income,
  coalesce(sum(case when coa.group_type = 'expense' and jl.dc = 'debit' then jl.amount else 0 end), 0) as expense
from public.journal_entries je
join public.journal_lines jl on jl.entry_id = je.id
join public.chart_of_accounts coa on coa.id = jl.account_id
where je.status = 'posted'
group by je.user_id, to_char(je.entry_date, 'YYYY-MM');



create table if not exists public.loan_disbursements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default nullif(current_setting('app.user_id', true), '')::uuid references public.user_settings(id) on delete cascade,
  loan_id uuid not null references public.loans(id) on delete restrict,
  account_id uuid not null references public.financial_accounts(id) on delete restrict,
  amount numeric(20,2) not null check (amount > 0),
  disbursement_date date not null,
  journal_entry_id uuid not null unique references public.journal_entries(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_loan_disbursements_loan on public.loan_disbursements(loan_id);


create or replace function public.disburse_lent_loan(
  p_loan_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_date date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_loan public.loans;
  v_account public.financial_accounts;
  v_cash_gl uuid;
  v_receivable_gl uuid;
  v_posted numeric(20,2);
  v_entry_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_loan from public.loans where id = p_loan_id and user_id = v_user and deleted_at is null for update;
  if not found or v_loan.direction <> 'lent' then raise exception 'LOAN_NOT_FOUND_OR_NOT_LENT'; end if;
  select * into v_account from public.financial_accounts where id = p_account_id and user_id = v_user and deleted_at is null and is_active;
  if not found then raise exception 'ACCOUNT_NOT_FOUND'; end if;
  if v_account.currency <> 'VND' then raise exception 'VND_ACCOUNT_REQUIRED'; end if;
  if p_amount is null or p_amount <= 0 or p_date is null then raise exception 'INVALID_DISBURSEMENT'; end if;
  select coalesce(sum(amount), 0) into v_posted from public.loan_disbursements where loan_id = p_loan_id;
  if v_posted + p_amount > v_loan.principal then raise exception 'EXCEEDS_LOAN_PRINCIPAL'; end if;

  select id into v_cash_gl from public.chart_of_accounts
  where user_id = v_user and code = case v_account.account_type
    when 'cash' then '111' when 'bank' then '112' when 'e_wallet' then '113'
    when 'savings' then '114' when 'foreign_currency' then '115'
    when 'investment' then '118' else '111' end
    and is_active and deleted_at is null;
  select id into v_receivable_gl from public.chart_of_accounts
  where user_id = v_user and code = '121' and is_active and deleted_at is null;
  if v_cash_gl is null or v_receivable_gl is null then raise exception 'GL_ACCOUNT_NOT_FOUND'; end if;

  v_entry_id := public.post_journal_entry(
    p_date,
    'Xuất tiền cho vay: ' || v_loan.name,
    null,
    jsonb_build_array(
      jsonb_build_object('account_id', v_receivable_gl, 'dc', 'debit', 'amount', p_amount),
      jsonb_build_object('account_id', v_cash_gl, 'dc', 'credit', 'amount', p_amount)
    )
  );
  insert into public.loan_disbursements(user_id, loan_id, account_id, amount, disbursement_date, journal_entry_id)
  values (v_user, p_loan_id, p_account_id, p_amount, p_date, v_entry_id);
  return v_entry_id;
end;
$$;



create or replace view public.v_account_balances
 as
select
  fa.id,
  fa.user_id,
  fa.opening_balance
    + coalesce(sum(case when jl.dc = 'debit' then jl.amount else -jl.amount end), 0)
    - coalesce(ld.amount, 0) as balance
from public.financial_accounts fa
left join public.chart_of_accounts ca
  on ca.user_id = fa.user_id and ca.deleted_at is null
  and ca.code = case fa.account_type
    when 'cash' then '111' when 'bank' then '112' when 'e_wallet' then '113'
    when 'savings' then '114' when 'foreign_currency' then '115'
    when 'investment' then '118' else '111' end
left join public.journal_lines jl on jl.account_id = ca.id
  and not exists (
    select 1 from public.loan_disbursements d where d.journal_entry_id = jl.entry_id
  )
left join (
  select account_id, sum(amount) as amount
  from public.loan_disbursements
  group by account_id
) ld on ld.account_id = fa.id
where fa.deleted_at is null
group by fa.id, fa.user_id, fa.opening_balance, ld.amount;


-- Loan cashflow ledger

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


-- Include opening balances in GL views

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

