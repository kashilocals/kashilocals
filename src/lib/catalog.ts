import { DEFAULT_TIME, rentalDays, rentalHours } from "@/components/site/format";
import { pool, q } from "./db";
import { bad } from "./http";

export type Area = { id: string; name: string; delivery_fee: number };
export type ModelAvailability = {
  model_id: string;
  type: "scooter" | "motorcycle";
  name: string;
  spec: string;
  model_year: number | null;
  condition: "good" | "very_good" | "like_new";
  price_per_day: number;
  deposit: number;
  image: string | null;
  free_count: number;
  max_from_one_partner: number;
};

export const CONDITION_LABEL = { good: "Good", very_good: "Very good", like_new: "Like new" } as const;

export async function listAreas(): Promise<Area[]> {
  return q<Area>("select id, name, delivery_fee from areas where is_active order by sort_order");
}

export async function listModels() {
  return q(
    `select id, type, name, spec, model_year, condition, price_per_day, deposit, image
       from vehicle_models where is_active order by type, sort_order`,
  );
}

// Today in Varanasi as 'YYYY-MM-DD'.
export function todayIST(): string {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

// The time now in Varanasi as 'HH:MM'.
export function nowTimeIST(): string {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(11, 16);
}

export function checkTripDates(from: string, to: string, fromTime = DEFAULT_TIME, toTime = DEFAULT_TIME) {
  const today = todayIST();
  if (from < today) throw bad("The pick-up date is in the past.");
  if (from === today && fromTime <= nowTimeIST()) throw bad("The pick-up time has passed. Choose a later time.");
  if (rentalHours(from, fromTime, to, toTime) <= 0) throw bad("The return time is before the pick-up time.");
  if (rentalDays(from, fromTime, to, toTime) > 30) throw bad("For more than 30 days, message us on WhatsApp.");
  const ahead = (Date.parse(from) - Date.parse(today)) / 86_400_000;
  if (ahead > 180) throw bad("We take requests up to six months ahead.");
}

export async function availability(input: {
  from: string;
  to: string;
  fromTime?: string;
  toTime?: string;
  area: string;
  delivery: "delivery" | "pickup";
  quantity: number;
  type?: "scooter" | "motorcycle";
}) {
  checkTripDates(input.from, input.to, input.fromTime, input.toTime);
  const area = await q<Area>("select id, name, delivery_fee from areas where id = $1 and is_active", [input.area]);
  if (!area.length) throw bad("Choose where you're staying from the list.");
  await pool.query("select release_expired_holds()");
  const rows = await q<ModelAvailability>("select * from model_availability($1, $2, $3, $4)", [
    input.from,
    input.to,
    input.area,
    input.delivery,
  ]);
  // What the website gets: how many are free and whether the request can be met. `max` is the most
  // one line of a request can have (one partner hands over a line), so a visitor choosing several
  // models can see per model whether their number fits. Which partner has them stays in the back office.
  const models = rows
    .filter((m) => !input.type || m.type === input.type)
    .map(({ free_count, max_from_one_partner, ...m }) => ({
      ...m,
      free: free_count,
      max: max_from_one_partner,
      enough: max_from_one_partner >= input.quantity,
    }));
  // Every search is logged: searches that found nothing measure demand as much as bookings do.
  await pool.query(
    `insert into availability_searches (pickup_date, return_date, area_id, delivery, quantity, vehicle_type, models_free, results)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.from,
      input.to,
      input.area,
      input.delivery,
      input.quantity,
      input.type ?? null,
      models.filter((m) => m.enough).length,
      JSON.stringify(models.map((m) => ({ model: m.model_id, free: m.free }))),
    ],
  );
  const days = rentalDays(input.from, input.fromTime ?? DEFAULT_TIME, input.to, input.toTime ?? DEFAULT_TIME);
  return { days, area: area[0], models };
}
