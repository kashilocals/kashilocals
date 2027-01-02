// Runs once when the server starts (Next.js instrumentation hook).
// Deletes visitors' ID files 30 days after their ride ends: a minute after start, then every 6 hours.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { purgeOldDocuments } = await import("./lib/documents");
  const run = async () => {
    try {
      const n = await purgeOldDocuments();
      if (n) console.log(`Deleted ${n} ID document file(s) 30 days after the ride.`);
    } catch (err) {
      console.error("Deleting old ID documents failed:", (err as Error).message);
    }
  };
  setTimeout(run, 60_000).unref();
  setInterval(run, 6 * 3600_000).unref();
}
