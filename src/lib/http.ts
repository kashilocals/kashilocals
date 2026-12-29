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
  if (!host || new URL(origin).host !== host) throw new ApiError(403, "Cross-site request refused.");
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

// Wraps a route handler: per-request, same-origin check, and every error turned into a JSON answer.
export function handle<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    // Every API answer depends on the request (session, database), so never prerender it at build time.
    await connection();
    try {
      sameOrigin(req);
      return await fn(req, ctx);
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
      if (code === "42P01" || code === "42703" || code === "42704") {
        console.error("Database is missing a migration. Run: npm run db:migrate", err);
        return Response.json(
          { error: "The database needs updating before this works. Run npm run db:migrate (or restart with npm run start:prod)." },
          { status: 503 },
        );
      }
      console.error(err);
      return Response.json({ error: "Something went wrong on our side." }, { status: 500 });
    }
  };
}
