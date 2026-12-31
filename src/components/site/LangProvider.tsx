"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { ClientContent } from "@/i18n/content";
import type { Lang } from "@/i18n/langs";

export type LangValue = ClientContent & {
  lang: Lang;
  dir: "ltr" | "rtl";
  // BCP 47 tag for dates in this language (with Latin digits), e.g. 'hi-IN-u-nu-latn'.
  locale: string;
};

const LangContext = createContext<LangValue | null>(null);

// Gives the visitor site's client components the page language and its text (set by the [lang] layout).
export function LangProvider({ value, children }: { value: LangValue; children: ReactNode }) {
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): LangValue {
  const v = useContext(LangContext);
  if (!v) throw new Error("useLang() must be used inside the visitor site's LangProvider");
  return v;
}
