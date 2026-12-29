/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type home from "@/content/home.json";
import { PhotoCredit } from "../Credits";
import { img } from "../format";

type Explore = (typeof home)["explore"];

// "More of Kashi": four photo tiles that open a pop-up with highlights from the Explore guide.
// A native modal <dialog>: focus moves into it, Esc closes it, focus returns to the tile.
export function GuideTiles({ explore }: { explore: Explore }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const titleId = useId();
  const tile = open === null ? null : explore.tiles[open];

  // Closing on hide keeps the page usable when the visitor follows "Open the guide": Next keeps
  // this page mounted but hidden, and an open modal would make the next page inert.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    return () => dialog?.close();
  }, []);

  const show = (i: number, btn: HTMLButtonElement) => {
    triggerRef.current = btn;
    setOpen(i);
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
    requestAnimationFrame(() => {
      d?.querySelector(".pb")?.scrollTo(0, 0);
      d?.querySelector(".pg2")?.scrollTo(0, 0);
    });
  };

  const onClose = () => {
    setOpen(null);
    triggerRef.current?.focus();
  };

  // A click on the dimmed backdrop (the dialog element itself) closes it.
  const onDialogClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  };

  return (
    <>
      <div className="bento" data-reveal="stagger">
        {explore.tiles.map((t, i) => (
          <button key={t.image} type="button" className="tile" aria-haspopup="dialog" onClick={(e) => show(i, e.currentTarget)}>
            <img src={img(t.image)} alt="" loading="lazy" />
            <span className="t">
              <b>{t.title}</b>
              <small>{t.subtitle}</small>
            </span>
            <em aria-hidden="true">→</em>
          </button>
        ))}
      </div>
      <dialog ref={dialogRef} className="pop" aria-labelledby={titleId} onClose={onClose} onClick={onDialogClick}>
        <button type="button" className="x" aria-label={explore.close} onClick={() => dialogRef.current?.close()}>
          ×
        </button>
        {tile && (
          <div className="pg2">
            <div className="pimg">
              <img src={img(tile.image)} alt={tile.title} />
              <PhotoCredit image={tile.image} />
            </div>
            <div className="pb">
              <h3 id={titleId}>{tile.title}</h3>
              <p>{tile.subtitle}.</p>
              <div className="list">
                {tile.items.map((it) => (
                  <div key={it.name}>
                    <b>{it.name}</b>
                    {it.text}
                    <br />
                    <i>{it.meta}</i>
                  </div>
                ))}
              </div>
              <div className="pnav">
                <span className="fine">{tile.note}</span>
                <Link className="btn" href={tile.href} onClick={() => dialogRef.current?.close()}>
                  {explore.openGuide}
                </Link>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}