-- Kashi Local: functions and views the website, partner app and dashboard read.

-- A block counts while it is not released, and a hold only until it expires.
create or replace function block_is_live(b vehicle_blocks) returns boolean
language sql stable as $$
  select b.released_at is null and (b.kind <> 'hold' or b.expires_at > now())
$$;

-- Offers that ran out of time: mark them expired, free their held vehicles and put the booking
-- back in the queue. Called before anything that counts or changes availability.
create or replace function release_expired_holds() returns int
language plpgsql as $$
declare
  n int;
begin
  with expired as (
    update offers set status = 'expired', answered_at = now()
    where status = 'pending' and expires_at <= now()
    returning id, booking_id, partner_id
  ), freed as (
    update vehicle_blocks b set released_at = now()
    from expired e
    where b.offer_id = e.id and b.kind = 'hold' and b.released_at is null
    returning b.id
  ), requeued as (
    update bookings k set status = 'requested'
    from expired e
    where k.id = e.booking_id and k.status = 'offered'
    returning k.id
  ), logged as (
    insert into events (actor, entity, entity_id, action, detail)
    select 'system', 'offer', e.id::text, 'expired',
           jsonb_build_object('booking_id', e.booking_id, 'partner_id', e.partner_id)
    from expired e
    returning 1
  )
  select count(*) into n from expired;

  update vehicle_blocks set released_at = now()
  where kind = 'hold' and released_at is null and expires_at <= now();

  return n;
end $$;

-- Vehicles of one model that can be offered for every day from p_from to p_to:
-- the partner is live, the partner hasn't switched the vehicle off, and no live block overlaps.
create or replace function free_vehicles(p_model text, p_from date, p_to date)
returns table (vehicle_id int, partner_id int, net_rate_per_day int)
language sql stable as $$
  select v.id, v.partner_id, v.net_rate_per_day
  from vehicles v
  join partners p on p.id = v.partner_id
  where v.model_id = p_model
    and v.status = 'available'
    and p.status = 'live'
    and not exists (
      select 1 from vehicle_blocks b
      where b.vehicle_id = v.id
        and block_is_live(b)
        and b.during && daterange(p_from, p_to, '[]')
    )
$$;

-- The public view of stock, for the website's ride page. Models, prices and counts only:
-- never which partner has them. For "Bring it to me", only partners who deliver to the area count.
-- free_count: all free vehicles; max_from_one_partner: the most one partner can supply, because
-- a booking for 2 is handed over by one partner.
create or replace function model_availability(
  p_from date, p_to date, p_area text default null, p_delivery delivery_mode default 'pickup'
)
returns table (
  model_id text, type vehicle_type, name text, spec text, model_year int,
  condition condition_band, price_per_day int, deposit int, image text,
  free_count int, max_from_one_partner int
)
language sql stable as $$
  with f as (
    select m.id as model_id, fv.partner_id
    from vehicle_models m
    cross join lateral free_vehicles(m.id, p_from, p_to) fv
    where m.is_active
      and (p_delivery = 'pickup'
           or exists (select 1 from partner_delivery_areas d
                      where d.partner_id = fv.partner_id and d.area_id = p_area))
  ), per_partner as (
    select model_id, partner_id, count(*)::int as n from f group by model_id, partner_id
  )
  select m.id, m.type, m.name, m.spec, m.model_year, m.condition, m.price_per_day, m.deposit, m.image,
         coalesce((select sum(n)::int from per_partner pp where pp.model_id = m.id), 0),
         coalesce((select max(n)     from per_partner pp where pp.model_id = m.id), 0)
  from vehicle_models m
  where m.is_active
  order by m.type, m.sort_order, m.price_per_day
$$;

-- Every partner, scored for one booking. The app sorts these by the dashboard's rule
-- (best margin, most reliable or nearest) and offers to the first that can take it.
create or replace function partner_candidates(p_booking int)
returns table (
  partner_id int, code text, business_name text, partner_status partner_status, base_area_id text,
  free_count int, delivers boolean, best_margin_per_day int, acceptance_rate numeric,
  same_area boolean, tried boolean
)
language sql stable as $$
  with b as (select * from bookings where id = p_booking),
  fv as (select f.* from b cross join lateral free_vehicles(b.model_id, b.pickup_date, b.return_date) f)
  select p.id, p.code, p.business_name, p.status, p.base_area_id,
         (select count(*)::int from fv where fv.partner_id = p.id),
         (b.delivery = 'pickup'
          or exists (select 1 from partner_delivery_areas d where d.partner_id = p.id and d.area_id = b.area_id)),
         (select b.price_per_day - min(fv.net_rate_per_day) from fv where fv.partner_id = p.id),
         (select round(count(*) filter (where o.status = 'accepted')::numeric
                       / nullif(count(*) filter (where o.status in ('accepted', 'declined', 'expired')), 0), 2)
            from offers o where o.partner_id = p.id),
         p.base_area_id = b.area_id,
         exists (select 1 from offers o
                 where o.booking_id = b.id and o.partner_id = p.id and o.status in ('declined', 'expired'))
  from partners p
  cross join b
  where p.status <> 'left'
  order by p.code
$$;

-- What each vehicle is doing today. Free / held / booked / on ride / repair / busy.
create or replace view vehicle_status_now as
select v.id as vehicle_id,
       v.registration_no,
       v.partner_id,
       v.model_id,
       case
         when v.status = 'retired'                         then 'retired'
         when p.status <> 'live'                           then 'partner_paused'
         when t.kind = 'booking' and k.status = 'handed_over' then 'on_ride'
         when v.status = 'unavailable'                     then 'busy'
         when t.kind = 'booking'                           then 'booked'
         when t.kind = 'hold'                              then 'held'
         when t.kind = 'repair'                            then 'repair'
         when t.kind in ('shop_rental', 'personal')        then 'busy'
         else 'free'
       end as status_now,
       t.kind      as block_kind,
       t.booking_id,
       k.code      as booking_code,
       t.during    as block_during
from vehicles v
join partners p on p.id = v.partner_id
left join lateral (
  select b.kind, b.booking_id, b.during
  from vehicle_blocks b
  left join bookings x on x.id = b.booking_id
  where b.vehicle_id = v.id
    and block_is_live(b)
    and (b.during @> current_date or x.status = 'handed_over')
  order by case b.kind when 'booking' then 1 when 'hold' then 2 else 3 end
  limit 1
) t on true
left join bookings k on k.id = t.booking_id;

-- One row per partner for the dashboard: fleet, free today, how often they accept,
-- the payout Kashi Local owes them, and the paper that expires first.
create or replace view partner_scorecard as
select p.id as partner_id,
       p.code,
       p.business_name,
       p.owner_name,
       p.phone,
       p.status,
       p.pause_reason,
       p.base_area_id,
       (select coalesce(array_agg(d.area_id order by d.area_id), '{}')
          from partner_delivery_areas d where d.partner_id = p.id)                         as delivery_areas,
       count(v.id) filter (where m.type = 'scooter'    and v.status <> 'retired')::int      as scooters,
       count(v.id) filter (where m.type = 'motorcycle' and v.status <> 'retired')::int      as motorcycles,
       count(v.id) filter (where m.type = 'scooter'    and s.status_now = 'free')::int      as scooters_free_today,
       count(v.id) filter (where m.type = 'motorcycle' and s.status_now = 'free')::int      as motorcycles_free_today,
       round(avg((m.price_per_day - v.net_rate_per_day)::numeric / m.price_per_day * 100)
             filter (where v.status <> 'retired'))::int                                     as avg_margin_pct,
       (select count(*)::int from offers o where o.partner_id = p.id
          and o.status in ('accepted', 'declined', 'expired'))                              as offers_answered,
       (select count(*)::int from offers o where o.partner_id = p.id and o.status = 'accepted') as offers_accepted,
       (select coalesce(sum(ps.partner_share), 0)::int from partner_settlements ps
          where ps.partner_id = p.id and ps.status = 'due')                                 as payout_due,
       least(p.rental_licence_expiry,
             min(v.insurance_expiry) filter (where v.status <> 'retired'),
             min(v.puc_expiry)       filter (where v.status <> 'retired'),
             min(v.permit_expiry)    filter (where v.status <> 'retired'))                  as next_paper_expiry
from partners p
left join vehicles v           on v.partner_id = p.id
left join vehicle_models m     on m.id = v.model_id
left join vehicle_status_now s on s.vehicle_id = v.id
group by p.id;

-- Bookings with the names the dashboard shows. Partner names stay in the back office.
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
       (k.status = 'handed_over' and k.return_date < current_date)                    as overdue
from bookings k
join customers c       on c.id = k.customer_id
join vehicle_models m  on m.id = k.model_id
join areas a           on a.id = k.area_id
left join partners p   on p.id = k.partner_id
left join offers o     on o.booking_id = k.id and o.status = 'pending'
left join partners op  on op.id = o.partner_id;
