import { notFound } from "./http";

export type IdParams = { params: Promise<{ id: string }> };
export type IdActionParams = { params: Promise<{ id: string; action: string }> };

export function toId(raw: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > 2_147_483_647) throw notFound();
  return n;
}
