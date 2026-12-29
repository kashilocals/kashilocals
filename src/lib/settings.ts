import { pool, type Db } from "./db";

export type RankRule = "margin" | "reliable" | "near";
export type Settings = {
  auto_offer: boolean;
  rank_rule: RankRule;
  offer_window_minutes: number;
  delivery_advance: number;
  hours: { open: string; close: string };
  contact: { whatsapp: string; instagram: string; facebook: string; email: string };
};

const DEFAULTS: Settings = {
  auto_offer: false,
  rank_rule: "margin",
  offer_window_minutes: 15,
  delivery_advance: 199,
  hours: { open: "07:00", close: "22:00" },
  contact: { whatsapp: "", instagram: "", facebook: "", email: "" },
};

export async function getSettings(db: Db = pool): Promise<Settings> {
  const r = await db.query<{ key: string; value: unknown }>("select key, value from settings");
  const s: Record<string, unknown> = { ...DEFAULTS };
  for (const row of r.rows) s[row.key] = row.value;
  return s as Settings;
}

export async function saveSettings(db: Db, patch: Partial<Settings>) {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    await db.query(
      `insert into settings (key, value, updated_at) values ($1, $2, now())
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
  }
}

// What the public website may know: contact details only, never the back-office switches.
export async function publicContact() {
  const s = await getSettings();
  return s.contact;
}
