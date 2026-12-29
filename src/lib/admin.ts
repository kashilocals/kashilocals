import { one, tx } from "./db";
import { logEvent, type Actor } from "./events";
import { notFound } from "./http";
import { autoOffer, withdrawOffers } from "./offers";
import { getSettings, saveSettings, type Settings } from "./settings";

// Live or paused. Pausing pulls back any offers waiting with the partner and stops new ones;
// none of their vehicles count on the website while paused.
export async function setPartnerStatus(partnerId: number, status: "live" | "paused", reason: string | undefined, actor: Actor) {
  const requeued = await tx(async (c) => {
    const p = await one<{ business_name: string }>(
      "update partners set status = $2, pause_reason = $3 where id = $1 returning business_name",
      [partnerId, status, status === "paused" ? (reason ?? "Paused by the team") : null],
      c,
    );
    if (!p) throw notFound("Partner not found");
    await logEvent(c, actor, "partner", partnerId, status === "live" ? "made_live" : "paused", { reason: reason ?? null });
    return status === "paused" ? withdrawOffers(c, { partnerId }, actor, `${p.business_name} paused`) : [];
  });
  if (requeued.length) await autoOffer(requeued);
  return { ok: true, requeued: requeued.length };
}

export async function updateSettings(patch: Partial<Settings>, actor: Actor) {
  await tx(async (c) => {
    await saveSettings(c, patch);
    await logEvent(c, actor, "setting", "dashboard", "changed", patch as Record<string, unknown>);
  });
  if (patch.auto_offer) await autoOffer();
  return getSettings();
}
