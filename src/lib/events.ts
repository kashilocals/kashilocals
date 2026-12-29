import { pool, type Db } from "./db";

export type Actor = { type: "visitor" | "admin" | "partner" | "system"; userId?: number | null };
export const SYSTEM: Actor = { type: "system" };
export const VISITOR: Actor = { type: "visitor" };

type Entity = "booking" | "vehicle" | "partner" | "offer" | "settlement" | "setting";

// One row in the audit trail: who did what to which record, and when.
export async function logEvent(
  db: Db,
  actor: Actor,
  entity: Entity,
  entityId: number | string,
  action: string,
  detail: Record<string, unknown> = {},
) {
  await db.query(
    "insert into events (actor, user_id, entity, entity_id, action, detail) values ($1, $2, $3, $4, $5, $6)",
    [actor.type, actor.userId ?? null, entity, String(entityId), action, JSON.stringify(detail)],
  );
}

export async function bookingHistory(bookingId: number) {
  const r = await pool.query(
    `select e.at, e.actor, e.action, e.detail, u.name as user_name
       from events e left join app_users u on u.id = e.user_id
      where (e.entity = 'booking' and e.entity_id = $1::text)
         or (e.entity = 'offer' and e.detail->>'booking_id' = $1::text)
      order by e.at, e.id`,
    [bookingId],
  );
  return r.rows as { at: string; actor: string; action: string; detail: Record<string, unknown>; user_name: string | null }[];
}
