-- Kashi Local: core schema (PostgreSQL 18)
--
-- Who sees what:
--   website      reads vehicle_models, areas and the model_availability() function only; adds bookings
--   partner app  reads and changes its own partner's vehicles, blocks, offers and bookings
--   dashboard    reads and changes everything
-- Visitors never see a partner: model_availability() returns models and counts, never who owns them.

create extension if not exists btree_gist;   -- lets one exclusion constraint stop double bookings
create extension if not exists citext;       -- case-insensitive email

-- ---------------------------------------------------------------- types

create type vehicle_type      as enum ('scooter', 'motorcycle');
create type condition_band    as enum ('good', 'very_good', 'like_new');
create type partner_status    as enum ('onboarding', 'live', 'paused', 'left');
-- the partner's own switch for a vehicle: can it be offered at all right now?
create type vehicle_status    as enum ('available', 'unavailable', 'retired');
-- why a vehicle can't be offered on some dates
create type block_kind        as enum ('hold', 'booking', 'shop_rental', 'repair', 'personal');
create type delivery_mode     as enum ('delivery', 'pickup');
create type booking_status    as enum ('requested', 'offered', 'accepted', 'confirmed',
                                       'handed_over', 'returned', 'settled',
                                       'waitlisted', 'cancelled');
create type offer_status      as enum ('pending', 'accepted', 'declined', 'expired', 'withdrawn');
create type payment_kind      as enum ('advance', 'rental', 'deposit', 'deposit_refund', 'delivery_fee');
create type payment_method    as enum ('upi', 'cash', 'card', 'bank_transfer');
create type settlement_status as enum ('due', 'paid');
create type user_role         as enum ('admin', 'partner');
create type actor_type        as enum ('visitor', 'admin', 'partner', 'system');

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- catalogue (public)

-- Where visitors stay. Drives the "Staying near" list and delivery.
create table areas (
  id            text primary key,                       -- 'assi'
  name          text not null unique,                   -- 'Assi / Bhelupur'
  delivery_fee  int  not null default 0 check (delivery_fee >= 0),
  sort_order    int  not null default 0,
  is_active     boolean not null default true
);

-- The public catalogue: one Kashi Local price per model, ending in 99.
create table vehicle_models (
  id             text primary key,                      -- 'activa'
  type           vehicle_type   not null,
  name           text           not null,               -- 'Honda Activa 6G'
  engine_cc      int            not null check (engine_cc > 0),
  transmission   text           not null check (transmission in ('gearless', 'geared')),
  spec           text           not null,               -- '110 cc · gearless'
  model_year     int,                                   -- typical year shown on the card
  condition      condition_band not null,
  price_per_day  int            not null check (price_per_day > 0 and price_per_day % 100 = 99),
  deposit        int            not null default 0 check (deposit >= 0),
  image          text,                                  -- file name in /public/img, no extension
  sort_order     int            not null default 0,
  is_active      boolean        not null default true,
  created_at     timestamptz    not null default now(),
  updated_at     timestamptz    not null default now()
);
create trigger vehicle_models_touch before update on vehicle_models
  for each row execute function touch_updated_at();

-- ---------------------------------------------------------------- partners and their vehicles (back office)

create table partners (
  id                     serial primary key,
  code                   text not null unique,          -- short code used in the dashboard: 'A'
  business_name          text not null,
  owner_name             text not null,
  phone                  text not null unique,          -- 10 digits
  whatsapp               text,
  base_area_id           text not null references areas (id),
  address                text,
  status                 partner_status not null default 'onboarding',
  pause_reason           text,
  rental_licence_no      text,                          -- Rent a Motor Cycle Scheme licence
  rental_licence_expiry  date,
  upi_id                 text,                          -- where weekly payouts go
  joined_on              date not null default current_date,
  notes                  text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create trigger partners_touch before update on partners
  for each row execute function touch_updated_at();

-- Areas a partner will deliver to ("Bring it to me"). Collection works from any partner.
create table partner_delivery_areas (
  partner_id  int  not null references partners (id) on delete cascade,
  area_id     text not null references areas (id),
  primary key (partner_id, area_id)
);

create table vehicles (
  id                serial primary key,
  partner_id        int  not null references partners (id),
  model_id          text not null references vehicle_models (id),
  registration_no   text not null unique,               -- 'UP65 AB 1234'
  plate_type        text not null default 'commercial' check (plate_type in ('commercial', 'private')),
  year              int,
  colour            text,
  condition         condition_band not null,
  net_rate_per_day  int  not null check (net_rate_per_day >= 0),   -- what the partner gets a day
  status            vehicle_status not null default 'available',
  insurance_expiry  date,
  puc_expiry        date,
  permit_expiry     date,
  photos            text[] not null default '{}',
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index vehicles_model_idx   on vehicles (model_id) where status = 'available';
create index vehicles_partner_idx on vehicles (partner_id);
create trigger vehicles_touch before update on vehicles
  for each row execute function touch_updated_at();

-- ---------------------------------------------------------------- people who log in

create table app_users (
  id             serial primary key,
  role           user_role not null,
  name           text not null,
  phone          text not null unique,
  partner_id     int references partners (id),
  pin_hash       text not null,                         -- scrypt, never the PIN itself
  is_active      boolean not null default true,
  last_login_at  timestamptz,
  created_at     timestamptz not null default now(),
  check ((role = 'partner') = (partner_id is not null))
);

create table sessions (
  token_hash  text primary key,                         -- sha-256 of the cookie value
  user_id     int  not null references app_users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index sessions_user_idx on sessions (user_id);

-- ---------------------------------------------------------------- visitors and bookings

create table customers (
  id          serial primary key,
  name        text not null,
  whatsapp    text not null unique,                     -- digits with country code: '919876543210'
  email       citext,
  created_at  timestamptz not null default now()
);

create sequence booking_code_seq start 1001;

create table bookings (
  id              serial primary key,
  code            text not null unique default ('KL-' || nextval('booking_code_seq')),
  customer_id     int  not null references customers (id),
  model_id        text not null references vehicle_models (id),
  quantity        int  not null check (quantity between 1 and 10),
  pickup_date     date not null,
  return_date     date not null,
  days            int  generated always as (greatest(return_date - pickup_date, 1)) stored,
  delivery        delivery_mode not null,
  area_id         text not null references areas (id),
  address         text,
  notes           text,
  status          booking_status not null default 'requested',
  partner_id      int references partners (id),         -- set when a partner accepts
  price_per_day   int  not null,                        -- the model's price when requested
  delivery_fee    int  not null default 0,
  rental_amount   int  generated always as (price_per_day * quantity * greatest(return_date - pickup_date, 1)) stored,
  total_amount    int  generated always as (price_per_day * quantity * greatest(return_date - pickup_date, 1) + delivery_fee) stored,
  deposit_amount  int  not null default 0,
  source          text not null default 'website' check (source in ('website', 'whatsapp', 'phone', 'walk_in')),
  cancel_reason   text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  confirmed_at    timestamptz,
  handed_over_at  timestamptz,
  returned_at     timestamptz,
  cancelled_at    timestamptz,
  check (return_date >= pickup_date),
  check (delivery = 'pickup' or nullif(trim(address), '') is not null)
);
create index bookings_status_idx   on bookings (status, pickup_date);
create index bookings_partner_idx  on bookings (partner_id, pickup_date);
create index bookings_customer_idx on bookings (customer_id);
create trigger bookings_touch before update on bookings
  for each row execute function touch_updated_at();

-- One row each time a booking is offered to a partner. Acceptance rates come from here.
create table offers (
  id              serial primary key,
  booking_id      int  not null references bookings (id) on delete cascade,
  partner_id      int  not null references partners (id),
  status          offer_status not null default 'pending',
  rank_rule       text check (rank_rule in ('margin', 'reliable', 'near', 'manual')),
  sent_at         timestamptz not null default now(),
  expires_at      timestamptz not null,
  answered_at     timestamptz,
  decline_reason  text,
  sent_by         int references app_users (id)
);
create unique index offers_one_pending on offers (booking_id) where status = 'pending';
create index offers_partner_idx on offers (partner_id, status);

-- Dates a vehicle can't be offered. Holds (an offer is out), bookings, and the partner's own
-- shop rentals, repairs or personal use. The exclusion constraint makes it impossible for two
-- live blocks on the same vehicle to overlap, so two visitors can never be promised one vehicle.
create table vehicle_blocks (
  id           bigserial primary key,
  vehicle_id   int  not null references vehicles (id) on delete cascade,
  kind         block_kind not null,
  during       daterange  not null check (not isempty(during)),   -- pick-up to return, both days included
  booking_id   int references bookings (id) on delete cascade,
  offer_id     int references offers (id),
  expires_at   timestamptz,                             -- holds only
  released_at  timestamptz,                             -- hold lapsed, offer declined or booking cancelled
  note         text,
  created_by   int references app_users (id),
  created_at   timestamptz not null default now(),
  check ((kind in ('hold', 'booking')) = (booking_id is not null)),
  check ((kind = 'hold') = (expires_at is not null)),
  constraint vehicle_blocks_no_overlap
    exclude using gist (vehicle_id with =, during with &&) where (released_at is null)
);
create index vehicle_blocks_booking_idx on vehicle_blocks (booking_id) where booking_id is not null;

-- ---------------------------------------------------------------- money

-- Money between the visitor and Kashi Local (UPI to Kashi Local's QR at handover).
create table payments (
  id           serial primary key,
  booking_id   int not null references bookings (id),
  kind         payment_kind   not null,
  amount       int            not null check (amount > 0),
  method       payment_method not null,
  reference    text,                                    -- UPI reference
  received_at  timestamptz not null default now(),
  recorded_by  int references app_users (id),
  note         text
);
create index payments_booking_idx on payments (booking_id);

-- The ledger: what each finished booking owes its partner. Paid out weekly by bank or UPI.
create table partner_settlements (
  id             serial primary key,
  booking_id     int not null unique references bookings (id),
  partner_id     int not null references partners (id),
  rental_amount  int not null,                          -- what the visitor paid for the ride
  partner_share  int not null,                          -- net rate x days for each vehicle
  commission     int generated always as (rental_amount - partner_share) stored,
  status         settlement_status not null default 'due',
  paid_on        date,
  reference      text,
  created_at     timestamptz not null default now()
);
create index partner_settlements_due_idx on partner_settlements (partner_id) where status = 'due';

-- ---------------------------------------------------------------- running the business

-- Switches the dashboard controls: auto-offer, how partners are ranked, offer window, contacts.
create table settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- Every change: who, what, when. The audit trail if anything is disputed.
create table events (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      actor_type not null,
  user_id    int references app_users (id),
  entity     text not null check (entity in ('booking', 'vehicle', 'partner', 'offer', 'settlement', 'setting')),
  entity_id  text not null,
  action     text not null,
  detail     jsonb not null default '{}'
);
create index events_entity_idx on events (entity, entity_id, at);

-- Every "Check availability" on the website. The pilot's real question is demand, so searches
-- that found nothing count as much as bookings.
create table availability_searches (
  id            bigserial primary key,
  searched_at   timestamptz not null default now(),
  pickup_date   date not null,
  return_date   date not null,
  area_id       text references areas (id),
  delivery      delivery_mode,
  quantity      int,
  vehicle_type  vehicle_type,
  models_free   int not null,                           -- how many models had enough stock
  results       jsonb not null default '[]'
);
create index availability_searches_at_idx on availability_searches (searched_at);
