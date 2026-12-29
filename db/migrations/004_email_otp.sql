-- 004: support visitor OTP login via both phone/WhatsApp and email, and expose customer email in booking_overview.

alter table customers alter column whatsapp drop not null;
alter table customers add constraint customers_contact_present check (whatsapp is not null or email is not null);
create unique index if not exists customers_email_unique on customers (email) where email is not null;

alter table login_codes add column if not exists channel text not null default 'phone' check (channel in ('phone', 'email'));
alter table login_codes add column if not exists target text;
update login_codes set target = phone where target is null;
alter table login_codes alter column target set not null;
alter table login_codes alter column phone drop not null;
create index if not exists login_codes_target_idx on login_codes (channel, target, created_at desc);

-- Append customer_email to the end of booking_overview (keeps existing column positions intact).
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
       c.email::text    as customer_email
from bookings k
join customers c       on c.id = k.customer_id
join vehicle_models m  on m.id = k.model_id
join areas a           on a.id = k.area_id
left join partners p   on p.id = k.partner_id
left join offers o     on o.booking_id = k.id and o.status = 'pending'
left join partners op  on op.id = o.partner_id;

