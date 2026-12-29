-- 003: vendor registration by the team, and visitor logins at booking time.

-- Vendors (back-office rental partners) are registered by the Kashi Local team, who give them a
-- temporary PIN. The vendor must choose their own PIN at first login.
alter table app_users add column must_change_pin boolean not null default false;

alter table partners add column email citext;
alter table partners add column documents_checked_on date;   -- when the team last saw licence, RCs and insurance

-- Visitors log in with a one-time code sent to their phone / WhatsApp before the final booking step.
-- The name is known only once they fill in their details.
alter table customers alter column name drop not null;
alter table customers add column last_login_at timestamptz;

create table customer_sessions (
  token_hash   text primary key,                        -- sha-256 of the cookie value
  customer_id  int  not null references customers (id) on delete cascade,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index customer_sessions_customer_idx on customer_sessions (customer_id);

create table login_codes (
  id          bigserial primary key,
  phone       text not null,                            -- digits with country code: '919876543210'
  code_hash   text not null,                            -- sha-256 of phone + code, never the code itself
  expires_at  timestamptz not null,
  attempts    int  not null default 0,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index login_codes_phone_idx on login_codes (phone, created_at desc);
