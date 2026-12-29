import { requireAdmin } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { handle } from "@/lib/http";

// GET /api/admin/insights: 30-day revenue, commission, booking conversion, top models, top areas,
// and missed-demand searches (availability checks that returned 0 free models).
export const GET = handle(async () => {
  await requireAdmin();
  const [summary, payouts, byStatus, topModels, topAreas, missedAreas, searchStats] = await Promise.all([
    one<{
      total_bookings: number;
      active_bookings: number;
      completed_bookings: number;
      cancelled_bookings: number;
      waitlisted_bookings: number;
      gross_booked_value: number;
    }>(
      `select count(*)::int as total_bookings,
              count(*) filter (where status in ('requested','offered','accepted','confirmed','handed_over'))::int as active_bookings,
              count(*) filter (where status in ('returned','settled'))::int as completed_bookings,
              count(*) filter (where status = 'cancelled')::int as cancelled_bookings,
              count(*) filter (where status = 'waitlisted')::int as waitlisted_bookings,
              coalesce(sum(total_amount) filter (where status <> 'cancelled'), 0)::int as gross_booked_value
         from bookings
        where created_at > now() - interval '30 days'`,
    ),
    one<{
      settlement_revenue: number;
      commission_earned: number;
      payouts_due: number;
      payouts_paid: number;
    }>(
      `select coalesce(sum(rental_amount), 0)::int as settlement_revenue,
              coalesce(sum(commission), 0)::int as commission_earned,
              coalesce(sum(partner_share) filter (where status = 'due'), 0)::int as payouts_due,
              coalesce(sum(partner_share) filter (where status = 'paid'), 0)::int as payouts_paid
         from partner_settlements
        where created_at > now() - interval '30 days'`,
    ),
    q<{ status: string; count: number }>(
      `select status::text as status, count(*)::int as count
         from bookings
        where created_at > now() - interval '30 days'
        group by status
        order by count desc`,
    ),
    q<{ model_name: string; bookings: number; revenue: number }>(
      `select m.name as model_name, count(*)::int as bookings,
              coalesce(sum(b.total_amount), 0)::int as revenue
         from bookings b join vehicle_models m on m.id = b.model_id
        where b.created_at > now() - interval '30 days' and b.status <> 'cancelled'
        group by m.name
        order by bookings desc, revenue desc
        limit 8`,
    ),
    q<{ area_name: string; bookings: number; searches: number }>(
      `select a.name as area_name,
              (select count(*)::int from bookings b where b.area_id = a.id and b.created_at > now() - interval '30 days') as bookings,
              (select count(*)::int from availability_searches s where s.area_id = a.id and s.searched_at > now() - interval '30 days') as searches
         from areas a
        order by bookings desc, searches desc
        limit 10`,
    ),
    q<{ area_name: string; missed: number }>(
      `select coalesce(a.name, 'Unknown') as area_name, count(*)::int as missed
         from availability_searches s left join areas a on a.id = s.area_id
        where s.models_free = 0 and s.searched_at > now() - interval '30 days'
        group by a.name
        order by missed desc
        limit 6`,
    ),
    one<{ total_searches: number; missed_searches: number }>(
      `select count(*)::int as total_searches,
              count(*) filter (where models_free = 0)::int as missed_searches
         from availability_searches
        where searched_at > now() - interval '30 days'`,
    ),
  ]);

  return Response.json({
    summary,
    payouts,
    byStatus,
    topModels,
    topAreas,
    missedAreas,
    searchStats,
  });
});

