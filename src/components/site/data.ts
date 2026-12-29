// Server-side reads for the visitor pages. Each one waits for a real request (connection()), so the
// page shell is prerendered and these parts stream in; callers must sit inside a <Suspense> boundary.
import { connection } from "next/server";
import { cache } from "react";
import { listAreas, listModels } from "@/lib/catalog";
import { publicContact } from "@/lib/settings";
import type { Area, CatalogModel, Contact } from "./format";

export const getContact = cache(async (): Promise<Contact> => {
  await connection();
  try {
    return await publicContact();
  } catch (err) {
    console.error("site: contact settings unavailable", err);
    return { whatsapp: "", instagram: "", facebook: "", email: "" };
  }
});

export const getAreas = cache(async (): Promise<Area[]> => {
  await connection();
  try {
    return await listAreas();
  } catch (err) {
    console.error("site: areas unavailable", err);
    return [];
  }
});

export const getModels = cache(async (): Promise<CatalogModel[]> => {
  await connection();
  try {
    return (await listModels()) as CatalogModel[];
  } catch (err) {
    console.error("site: models unavailable", err);
    return [];
  }
});

// The month in Varanasi (0 = January), read at request time.
export async function monthIST(): Promise<number> {
  await connection();
  return new Date(Date.now() + 5.5 * 3600_000).getUTCMonth();
}
