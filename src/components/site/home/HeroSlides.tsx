/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
"use client";

import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react";
import { PhotoCredit } from "../Credits";
import { img } from "../format";
import { useReducedMotion } from "../hooks";

type Slide = { image: string; title: string; position?: string };
type Hero = { badge: string; title: string; text: string; dotsLabel: string; slideMs: number };

// Full-bleed photo slideshow with a slow zoom (CSS) and progress dots. It stops moving when the
// visitor prefers reduced motion and pauses while the tab is hidden, as on the static site.
// On a phone, a sideways swipe moves to the next or previous photo.
export function HeroSlides({ hero, slides }: { hero: Hero; slides: Slide[] }) {
  const [cur, setCur] = useState(0);
  const [round, setRound] = useState(0);
  const reduced = useReducedMotion();
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const ms = hero.slideMs;

  useEffect(() => {
    if (reduced || slides.length < 2) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setCur((c) => (c + 1) % slides.length), ms);
    };
    const onVisibility = () => (document.hidden ? clearTimeout(timer) : start());
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [cur, round, reduced, ms, slides.length]);

  const choose = (i: number) => {
    setCur(i);
    setRound((r) => r + 1);
  };

  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    touchRef.current = t ? { x: t.clientX, y: t.clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = touchRef.current;
    const t = e.changedTouches[0];
    touchRef.current = null;
    if (!s || !t || slides.length < 2) return;
    const dx = t.clientX - s.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(t.clientY - s.y) * 1.5) {
      choose((cur + (dx < 0 ? 1 : -1) + slides.length) % slides.length);
    }
  };

  return (
    <section className="hero" aria-labelledby="hero-h1" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="stage">
        {slides.map((s, i) => (
          <div key={s.image} className={`slide${i === cur ? " on" : ""}`}>
            <img
              src={img(s.image)}
              alt={s.title}
              style={s.position ? { objectPosition: s.position } : undefined}
              loading={i ? "lazy" : undefined}
              fetchPriority={i ? undefined : "high"}
            />
          </div>
        ))}
      </div>
      <div className="hin">
        <span className="soon">{hero.badge}</span>
        <h1 id="hero-h1">{hero.title}</h1>
        <p>{hero.text}</p>
        <div className="place">
          <span>{slides[cur]?.title}</span>
          <div className="dots" role="group" aria-label={hero.dotsLabel}>
            {slides.map((s, i) => (
              <button
                key={i === cur ? `on-${round}` : s.image}
                type="button"
                className={i === cur ? "on" : undefined}
                style={{ "--dur": `${ms}ms` } as CSSProperties}
                aria-label={s.title}
                aria-current={i === cur ? "true" : undefined}
                onClick={() => choose(i)}
              />
            ))}
          </div>
        </div>
      </div>
      <PhotoCredit image={slides[cur]?.image} />
    </section>
  );
}