// The website's languages, chosen for who visits Kashi: Indians (Hindi, Bengali, English),
// independent travellers from Japan, Korea, Germany, France, Spain and Israel, and Buddhist
// pilgrims from Thailand and Japan. Safe to import anywhere (proxy, server and browser). English is
// the source; the others are in content/i18n.
export const LANGS = [
  { code: "en", name: "English", dir: "ltr", tag: "en-IN" },
  { code: "hi", name: "हिन्दी", dir: "ltr", tag: "hi-IN" },
  { code: "bn", name: "বাংলা", dir: "ltr", tag: "bn-IN" },
  { code: "ja", name: "日本語", dir: "ltr", tag: "ja-JP" },
  { code: "ko", name: "한국어", dir: "ltr", tag: "ko-KR" },
  { code: "de", name: "Deutsch", dir: "ltr", tag: "de-DE" },
  { code: "fr", name: "Français", dir: "ltr", tag: "fr" },
  { code: "es", name: "Español", dir: "ltr", tag: "es" },
  { code: "he", name: "עברית", dir: "rtl", tag: "he-IL" },
  { code: "th", name: "ไทย", dir: "ltr", tag: "th-TH" },
] as const;

export type Lang = (typeof LANGS)[number]["code"];
export const DEFAULT_LANG: Lang = "en";
// Remembers the visitor's choice; the proxy reads it to serve that language on every page.
export const LANG_COOKIE = "kl_lang";

export const isLang = (s: string | undefined | null): s is Lang => !!s && LANGS.some((l) => l.code === s);
export const langInfo = (code: Lang) => LANGS.find((l) => l.code === code) ?? LANGS[0];

// Dates in the page's language, always with Latin digits so they match the 24-hour times, and on the
// Western calendar (Thai would otherwise show Buddhist-era years).
export const dateLocale = (code: Lang) => `${langInfo(code).tag}-u-ca-gregory-nu-latn`;

// The best of our languages for an Accept-Language header ('fr-CH,fr;q=0.9,en;q=0.8'), else English.
export function fromAcceptLanguage(header: string | null): Lang {
  if (!header) return DEFAULT_LANG;
  const wanted = header
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { base: tag.toLowerCase().split("-")[0], q: q ? Number(q) : 1 };
    })
    .filter((w) => w.base && !Number.isNaN(w.q))
    .sort((a, b) => b.q - a.q);
  for (const w of wanted) if (isLang(w.base)) return w.base;
  return DEFAULT_LANG;
}
