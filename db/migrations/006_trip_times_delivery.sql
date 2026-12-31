-- 006: pick-up and return times, and round-trip delivery charged per vehicle.
--
-- Times: the service runs round the clock, so a visitor now picks a time (24-hour, Varanasi time)
-- as well as a date for pick-up and for return. A rental day is 24 hours from the pick-up time:
-- 18 Jan 10:00 to 20 Jan 10:00 is 2 days, to 20 Jan 13:00 is 3 days, and anything up to 24 hours
-- is 1 day. Bookings made before this migration get 08:00 for both, so their day count is unchanged.
--
-- Delivery: areas.delivery_fee is now the one-way fare for one vehicle. "Bring it to me" covers
-- dropping the vehicle off and collecting it again, so a booking line is charged
-- 2 x fare x vehicles. Every area starts at Rs 99 one way; the team can change an area on the
-- dashboard's catalogue page. Existing bookings keep the fee they were quoted.

alter table bookings
  add column pickup_time time not null default '08:00',
  add column return_time time not null default '08:00';

-- days, rental_amount and total_amount are generated from the dates; they now use the times too.
-- The view reads them, so it is dropped first and rebuilt below.
drop view booking_overview;

alter table bookings
  drop column total_amount,
  drop column rental_amount,
  drop column days;

alter table bookings
  add column days int generated always as (
    greatest(ceil(extract(epoch from ((return_date + return_time) - (pickup_date + pickup_time))) / 86400.0)::int, 1)
  ) stored,
  add column rental_amount int generated always as (
    price_per_day * quantity
      * greatest(ceil(extract(epoch from ((return_date + return_time) - (pickup_date + pickup_time))) / 86400.0)::int, 1)
  ) stored,
  add column total_amount int generated always as (
    price_per_day * quantity
      * greatest(ceil(extract(epoch from ((return_date + return_time) - (pickup_date + pickup_time))) / 86400.0)::int, 1)
      + delivery_fee
  ) stored;

update areas set delivery_fee = 99;

create view booking_overview as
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
       (k.status = 'handed_over'
          and (k.return_date + k.return_time) < (now() at time zone 'Asia/Kolkata'))   as overdue,
       c.email::text    as customer_email,
       k.request_id,
       k.documents_required,
       (select count(*)::int from request_documents d
          where d.request_id = k.request_id and d.status = 'verified')                as documents_verified,
       (select count(*)::int from request_documents d
          where d.request_id = k.request_id and d.status = 'rejected')                as documents_rejected,
       to_char(k.pickup_time, 'HH24:MI') as pickup_time,
       to_char(k.return_time, 'HH24:MI') as return_time
from bookings k
join customers c       on c.id = k.customer_id
join vehicle_models m  on m.id = k.model_id
join areas a           on a.id = k.area_id
left join partners p   on p.id = k.partner_id
left join offers o     on o.booking_id = k.id and o.status = 'pending'
left join partners op  on op.id = o.partner_id;
