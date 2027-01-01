"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { isLang } from "@/i18n/langs";

// The address without a language prefix. The proxy serves /rides from /en/rides, so the pathname can
// read '/en' during hydration and '/' just after: that is the same page, not a navigation.
function bare(pathname: string) {
  const [, first, ...rest] = pathname.split("/");
  return isLang(first) ? `/${rest.join("/")}` : pathname;
}

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Site-wide motion, styled in styles/site/motion.css. Renders nothing.
//
// Scroll reveal: an element marked data-reveal="up" (or "stagger", whose children enter one after
// another) fades up the first time it scrolls into view. Elements already on screen when they
// appear are only marked shown, so nothing above the fold waits to be seen. Content that streams
// in later or arrives with a new page is picked up by a MutationObserver.
//
// Page enter: after a client-side navigation the new page fades in.
//
// Nothing is hidden until this has run, so without JavaScript (or with reduced motion) every
// section is simply visible.
export function Motion() {
  const page = bare(usePathname());
  const last = useRef<string | null>(null);

  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".kl");
    if (!root || calm() || !("IntersectionObserver" in window)) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("in");
          io.unobserve(e.target);
        }
      },
      // Threshold 0: reveal as soon as the top edge is in view, so even a section taller than
      // the screen (a ghat plate or the trips table on a phone) is always revealed.
      { rootMargin: "0px 0px -8% 0px", threshold: 0 },
    );

    const seen = new WeakSet<Element>();
    const scan = () => {
      for (const el of root.querySelectorAll("[data-reveal]")) {
        if (seen.has(el)) continue;
        seen.add(el);
        const r = el.getBoundingClientRect();
        const onScreen = r.height > 0 && r.top < window.innerHeight && r.bottom > 0;
        if (onScreen) el.classList.add("shown");
        else io.observe(el);
      }
    };

    scan();
    root.classList.add("motion");

    let frame = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    });
    mo.observe(root, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frame);
      mo.disconnect();
      io.disconnect();
      root.classList.remove("motion");
    };
  }, []);

  // Before paint, so the new page never shows for a frame before fading in.
  useLayoutEffect(() => {
    // Only a real change of page animates. On the first load the page may still be hydrating, and
    // adding a class to it then makes React report a mismatch.
    const previous = last.current;
    last.current = page;
    if (previous === null || previous === page || calm()) return;
    for (const main of document.querySelectorAll<HTMLElement>(".kl main")) {
      main.classList.remove("enter");
      void main.offsetWidth; // restart the animation
      main.classList.add("enter");
    }
  }, [page]);

  return null;
}
