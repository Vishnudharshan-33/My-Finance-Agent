-- Expense tracker schema (Supabase / Postgres)

create table if not exists public.expenses (
  id               uuid primary key default gen_random_uuid(),
  amount           numeric(12,2) not null check (amount > 0),
  direction        text not null default 'debit' check (direction in ('debit','credit')),
  merchant         text,
  merchant_key     text,
  category         text,
  note             text,
  status           text not null default 'pending' check (status in ('pending','categorized','ignored')),
  source           text not null default 'sms' check (source in ('sms','manual')),
  auto_categorized boolean not null default false,
  raw_sms          text,
  sender           text,
  sms_hash         text unique,           -- dedupes double-forwarded SMS
  txn_at           timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
create index if not exists expenses_txn_at_idx   on public.expenses (txn_at desc);
create index if not exists expenses_status_idx   on public.expenses (status);
create index if not exists expenses_category_idx on public.expenses (category);

-- learned "merchant -> category" memory; after 2 identical answers the bot auto-categorizes
create table if not exists public.merchant_rules (
  merchant_key text primary key,
  category     text not null,
  hits         int  not null default 1,
  updated_at   timestamptz not null default now()
);

create table if not exists public.budgets (
  category      text primary key,
  monthly_limit numeric(12,2) not null check (monthly_limit > 0)
);

-- when you tap "Custom", the next text you send is treated as the category/note
create table if not exists public.awaiting_input (
  chat_id    bigint primary key,
  expense_id uuid not null references public.expenses(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Lock everything down: only the service-role key (used by Edge Functions / dashboard) can access.
alter table public.expenses        enable row level security;
alter table public.merchant_rules  enable row level security;
alter table public.budgets         enable row level security;
alter table public.awaiting_input  enable row level security;
