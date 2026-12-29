"use client";

import { useState } from "react";
import type explore from "@/content/explore.json";
import { useStored } from "../hooks";
import { MOTIFS } from "../icons";

type Experiences = (typeof explore)["experiences"];
const TAG_KEY = "kl-tag";

// "Things to do" cards with tag filters. The chosen filter is remembered, as on the static site.
export function ThingsToDo({ data }: { data: Experiences }) {
  const tags = [data.allLabel, ...new Set(data.items.flatMap((x) => x.tags))];
  const raw = useStored(TAG_KEY);
  const [picked, setPicked] = useState<string | null>(null);
  let remembered: string | null = null;
  try {
    remembered = raw ? (JSON.parse(raw) as string) : null;
  } catch {
    remembered = raw;
  }
  const tag = picked ?? (remembered && tags.includes(remembered) ? remembered : data.allLabel);

  const choose = (t: string) => {
    setPicked(t);
    try {
      window.localStorage.setItem(TAG_KEY, JSON.stringify(t));
    } catch {
      /* not remembered */
    }
  };

  const shown = data.items.filter((x) => tag === data.allLabel || x.tags.includes(tag));
  return (
    <>
      <div className="filters" role="group" aria-label={data.filterLabel}>
        {tags.map((t) => (
          <button key={t} type="button" aria-pressed={t === tag} onClick={() => choose(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="grid3">
        {shown.map((x, i) => (
          <article className="card" key={x.title}>
            <div className={`xi t${i % 3}`}>
              <svg viewBox="0 0 64 64" aria-hidden="true">
                {MOTIFS[x.icon]}
              </svg>
            </div>
            <h3>{x.title}</h3>
            <p>{x.text}</p>
            <div className="meta">
              <span>
                <b>{x.when}</b> · {x.duration}
              </span>
              <span>{x.price}</span>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
