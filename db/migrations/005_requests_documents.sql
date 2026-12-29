-- 005: several vehicles in one website request, and the visitor's ID documents.
--
-- A visitor can now pick more than one model in a single request (say 2 Activas and 1 Pulsar).
-- Each model becomes its own booking line, so offers, holds, partner acceptance and payouts keep
-- working one model at a time (and different partners can take different lines). The lines share
-- one row in `requests`.
--
-- With every website request the visitor uploads their Aadhaar card and driving licence (PDF or a
-- photo). The team or the partner who accepted a line checks them; a booking that needs documents
-- can't be confirmed until both are verified.

create type document_kind   as enum ('aadhaar', 'driving_licence');
create type document_status as enum ('pending', 'verified', 'rejected');

create table requests (
  id           serial primary key,
  customer_id  int not null references customers (id),
  created_at   timestamptz not null default now()
);
create index requests_customer_idx on requests (customer_id);

alter table bookings add column request_id int references requests (id);
-- Bookings made before this migration had no uploads, so they stay exempt.
alter table bookings add column documents_required boolean not null default false;
create index bookings_request_idx on bookings (request_id) where request_id is not null;

-- One current file per kind per request. A re-upload (after a rejection) replaces the file and
-- puts it back to pending. Files are kept in the database and only served to the team and to the
-- partner who accepted a line of the request, never on a public URL.
create table request_documents (
  id             bigserial primary key,
  request_id     int  not null references requests (id) on delete cascade,
  kind           document_kind not null,
  file_name      text not null,
  mime_type      text not null,
  size_bytes     int  not null check (size_bytes > 0),
  content        bytea not null,
  status         document_status not null default 'pending',
  reject_reason  text,
  reviewed_by    int references app_users (id),
  reviewed_at    timestamptz,
  uploaded_at    timestamptz not null default now(),
  unique (request_id, kind)
);

-- Append the request and document columns to the end of booking_overview (keeps existing column
-- positions intact, as 004 did).
create or replace view booking_overview as
select k.id,
       k.code,
       k.status,
       k.created_at,
       k.pickup_date,
       k.return_date,
       k.days,
       k.quantity,
       k.delivery,
       k.area_id,
       a.name           as area_name,
       k.address,
       k.notes,
       k.model_id,
       m.name           as model_name,
       m.type           as vehicle_type,
       k.price_per_day,
       k.rental_amount,
       k.delivery_fee,
       k.total_amount,
       k.deposit_amount,
       c.name           as customer_name,
       c.whatsapp       as customer_whatsapp,
       k.partner_id,
       p.code           as partner_code,
       p.business_name  as partner_name,
       o.id             as pending_offer_id,
       o.partner_id     as offered_partner_id,
       op.business_name as offered_partner_name,
       o.expires_at     as offer_expires_at,
       (select coalesce(array_agg(v.registration_no order by v.registration_no), '{}')
          from vehicle_blocks b join vehicles v on v.id = b.vehicle_id
          where b.booking_id = k.id and b.kind = 'booking' and b.released_at is null) as vehicles,
       (k.status = 'handed_over' and k.return_date < current_date)                    as overdue,
       c.email::text    as customer_email,
       k.request_id,
       k.documents_required,
       (select count(*)::int from request_documents d
          where d.request_id = k.request_id and d.status = 'verified')                as documents_verified,
       (select count(*)::int from request_documents d
          where d.request_id = k.request_id and d.status = 'rejected')                as documents_rejected
from bookings k
join customers c       on c.id = k.customer_id
join vehicle_models m  on m.id = k.model_id
join areas a           on a.id = k.area_id
left join partners p   on p.id = k.partner_id
left join offers o     on o.booking_id = k.id and o.status = 'pending'
left join partners op  on op.id = o.partner_id;
