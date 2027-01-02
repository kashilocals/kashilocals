import { connection } from "next/server";
import { ZodError, type ZodType } from "zod";

// An error the API reports to the caller as-is, with an HTTP status.
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const bad = (msg: string) => new ApiError(400, msg);
export const conflict = (msg: string) => new ApiError(409, msg);
export const notFound = (msg = "Not found") => new ApiError(404, msg);

export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    throw bad("The request body must be JSON.");
  }
  return schema.parse(body);
}

// Browsers send Origin on every cross-site POST. Refusing a foreign Origin, together with
// SameSite=Lax session cookies, stops other sites from acting with a logged-in user's session.
export function sameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    // "null" (sandboxed pages, some redirects) isn't a URL: treated as foreign below
  }
  if (!host || originHost !== host) throw new ApiError(403, "Cross-site request refused.");
}

// The visitor's address, for rate limits. The hosting's edge proxy (Cloudflare on Render) sets
// cf-connecting-ip / true-client-ip itself and overwrites anything the visitor sends; without it,
// fall back to the first x-forwarded-for entry.
export function clientIp(req: Request): string {
  const h = req.headers;
  const direct = h.get("cf-connecting-ip") ?? h.get("true-client-ip");
  if (direct?.trim()) return direct.trim();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}

// A small in-memory "N per hour per key" limiter. Old keys are swept so the map can't grow forever.
export function hourlyLimiter(max: number, message: string) {
  const log = new Map<string, number[]>();
  let swept = Date.now();
  return (key: string) => {
    const now = Date.now();
    if (now - swept > 600_000) {
      for (const [k, list] of log) if (!list.some((t) => now - t < 3600_000)) log.delete(k);
      swept = now;
    }
    const list = (log.get(key) ?? []).filter((t) => now - t < 3600_000);
    if (list.length >= max) throw new ApiError(429, message);
    list.push(now);
    log.set(key, list);
  };
}

// API answers carry sessions and personal details: never let a browser or proxy keep them,
// unless the route chose its own caching.
function noStore(res: Response) {
  try {
    if (!res.headers.has("cache-control")) res.headers.set("cache-control", "private, no-store");
  } catch {
    // some responses (redirects) have read-only headers
  }
  return res;
}

// The error for the server log: its code and message, without pg's "detail" (which can quote
// a visitor's phone number or email from the row that failed).
function logLine(err: unknown) {
  if (!(err instanceof Error)) return err;
  const code = (err as { code?: string }).code;
  return `${code ? `[${code}] ` : ""}${err.stack ?? err.message}`;
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

// Wraps a route handler: per-request, same-origin check, and every error turned into a JSON answer.
export function handle<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    // Every API answer depends on the request (session, database), so never prerender it at build time.
    await connection();
    try {
      sameOrigin(req);
      return noStore(await fn(req, ctx));
    } catch (err) {
      if (err instanceof ApiError) return Response.json({ error: err.message }, { status: err.status });
      if (err instanceof ZodError) {
        const first = err.issues[0];
        const where = first?.path?.length ? `${first.path.join(".")}: ` : "";
        return Response.json({ error: `${where}${first?.message ?? "Invalid input"}` }, { status: 400 });
      }
      const code = (err as { code?: string }).code;
      if (code === "23P01") {
        return Response.json({ error: "That vehicle is already taken for some of those days." }, { status: 409 });
      }
      // Missing table, column or type: the code is newer than the database (a migration hasn't run).
      // Say so in the server log only; visitors get the usual message.
      if (code === "42P01" || code === "42703" || code === "42704") {
        console.error("Database is missing a migration. Run: npm run db:migrate", logLine(err));
      } else {
        console.error(logLine(err));
      }
      return Response.json({ error: "Something went wrong on our side." }, { status: 500 });
    }
  };
}
