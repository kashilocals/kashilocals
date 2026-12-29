"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type JumpLink = { label: string; href: string; id?: string };

// The row of pills under the header on the guide pages. The pill for the section in view is
// highlighted and scrolled into the row, as on the static site.
export function JumpNav({ label, links }: { label: string; links: JumpLink[] }) {
  const [active, setActive] = useState("");
  const rowRef = useRef<HTMLElement>(null);
  const ids = links.filter((l) => l.href.startsWith("#")).map((l) => l.href.slice(1));
  const key = ids.join(" ");

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-40% 0px -55% 0px" },
    );
    key
      .split(" ")
      .map((id) => document.getElementById(id))
      .forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [key]);

  useEffect(() => {
    if (!active) return;
    const pill = rowRef.current?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    const row = rowRef.current;
    if (!pill || !row) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({ left: pill.offsetLeft - row.clientWidth / 2 + pill.clientWidth / 2, behavior: calm ? "auto" : "smooth" });
  }, [active]);

  return (
    <div className="jumpbar">
      <nav className="jump" aria-label={label} ref={rowRef}>
        {links.map((l) => {
          const id = l.href.startsWith("#") ? l.href.slice(1) : undefined;
          return id ? (
            <a key={l.href} href={l.href} data-id={id} className={active === id ? "on" : undefined}>
              {l.label}
            </a>
          ) : (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
