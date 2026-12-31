// The visitor site's text in each language. English lives in src/content/*.json and is the source
// of truth; each other language is one flat file in src/content/i18n/<lang>.json mapping a path
// ("rides.details.submit") to its translation. A missing or stale entry falls back to English, so a
// new English line shows in English until it's translated. Server-only: it imports every language.
import explore from "@/content/explore.json";
import ghats from "@/content/ghats.json";
import home from "@/content/home.json";
import bn from "@/content/i18n/bn.json";
import de from "@/content/i18n/de.json";
import es from "@/content/i18n/es.json";
import fr from "@/content/i18n/fr.json";
import he from "@/content/i18n/he.json";
import hi from "@/content/i18n/hi.json";
import ja from "@/content/i18n/ja.json";
import ko from "@/content/i18n/ko.json";
import th from "@/content/i18n/th.json";
import rides from "@/content/rides.json";
import rules from "@/content/rules.json";
import site from "@/content/site.json";
import ui from "@/content/ui.json";
import { DEFAULT_LANG, isLang, type Lang } from "./langs";

const EN = { site, home, rides, rules, ui, ghats, explore };
export type Content = typeof EN;

const TRANSLATIONS: Record<Lang, Record<string, string>> = { en: {}, hi, bn, ja, ko, de, fr, es, he, th };

// Put each translated string at its path, only where English has a string there.
function apply(target: Content, flat: Record<string, string>) {
  for (const [path, text] of Object.entries(flat)) {
    if (typeof text !== "string" || !text) continue;
    const parts = path.split(".");
    const last = parts.pop()!;
    let node: unknown = target;
    for (const p of parts) node = node && typeof node === "object" ? (node as Record<string, unknown>)[p] : undefined;
    if (node && typeof node === "object" && typeof (node as Record<string, unknown>)[last] === "string") {
      (node as Record<string, unknown>)[last] = text;
    }
  }
  return target;
}

const built = new Map<Lang, Content>();

export function getContent(lang: Lang): Content {
  let c = built.get(lang);
  if (!c) {
    c = lang === DEFAULT_LANG ? EN : apply(structuredClone(EN), TRANSLATIONS[lang]);
    built.set(lang, c);
  }
  return c;
}

// The [lang] route segment as one of our languages (the proxy only ever routes known ones).
export const asLang = (s: string): Lang => (isLang(s) ? s : DEFAULT_LANG);

// What the browser needs for the client components (header, booking, My bookings), not the guides.
export function clientContent(lang: Lang) {
  const c = getContent(lang);
  return { site: c.site, rides: c.rides, rules: c.rules, ui: c.ui };
}
export type ClientContent = ReturnType<typeof clientContent>;
