/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { PhotoCredit } from "../Credits";
import { img } from "../format";

type Photo = { image: string; title: string };
type Copy = { label: string; close: string; prev: string; next: string };

// Full-screen photo viewer. The page renders its own buttons with data-view="<index>" on top of
// each photo (so the page itself stays server-rendered); a click on one opens the viewer there.
// Arrow keys or a swipe move between photos, Esc or a click on the dark area closes it, and focus
// returns to the button that opened it. A native modal <dialog>, like the home page pop-up.
export function PhotoViewer({ photos, copy }: { photos: Photo[]; copy: Copy }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const [cur, setCur] = useState<number | null>(null);
  const titleId = useId();
  const n = photos.length;
  const photo = cur === null ? null : photos[cur];

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as Element | null)?.closest<HTMLElement>("[data-view]");
      if (!btn) return;
      const i = Number(btn.dataset.view);
      if (!Number.isInteger(i) || i < 0 || i >= n) return;
      triggerRef.current = btn;
      setCur(i);
      const d = dialogRef.current;
      if (d && !d.open) d.showModal();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [n]);

  // Close if the page is hidden or left while the viewer is open (see GuideTiles).
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    return () => dialog?.close();
  }, []);

  // Load the photos either side, so moving on is instant.
  useEffect(() => {
    if (cur === null || n < 2) return;
    for (const j of [(cur + 1) % n, (cur - 1 + n) % n]) new Image().src = img(photos[j].image);
  }, [cur, n, photos]);

  const go = (step: number) => setCur((c) => (c === null ? c : (c + step + n) % n));
  const close = () => dialogRef.current?.close();

  const onKeyDown = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
    else return;
    e.preventDefault();
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    swipeRef.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    else if (Math.abs(dx) < 6 && Math.abs(dy) < 6 && e.target === e.currentTarget) close();
  };

  const onClose = () => {
    setCur(null);
    triggerRef.current?.focus();
  };

  return (
    <dialog ref={dialogRef} className="viewer" aria-label={copy.label} aria-describedby={titleId} onClose={onClose} onKeyDown={onKeyDown}>
      {photo && cur !== null && (
        <>
          <button type="button" className="vx" aria-label={copy.close} onClick={close}>
            ×
          </button>
          <div className="vstage" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
            <img key={photo.image} src={img(photo.image)} alt={photo.title} draggable={false} />
          </div>
          <div className="vbar">
            <p id={titleId}>
              <b>{photo.title}</b>
              <span>
                {cur + 1} of {n}
              </span>
            </p>
            <PhotoCredit image={photo.image} />
          </div>
          {n > 1 && (
            <>
              <button type="button" className="vnav prev" aria-label={copy.prev} onClick={() => go(-1)}>
                ‹
              </button>
              <button type="button" className="vnav next" aria-label={copy.next} onClick={() => go(1)}>
                ›
              </button>
            </>
          )}
        </>
      )}
    </dialog>
  );
}
