import type { CSSProperties } from "react";
import type home from "@/content/home.json";
import { fill } from "../format";

type Copy = (typeof home)["reviews"];
type Review = { name: string; from: string; ride: string; when: string; rating: number; text: string };

// "What riders say", above More of Kashi. Real reviews come from home.json (reviews.items). Until
// there are some, the section is hidden on the live site; while developing, the samples show with a
// "Sample" badge so the layout can be checked. Made-up reviews never reach visitors.
export function Reviews({ copy }: { copy: Copy }) {
  const real: Review[] = copy.items;
  const sample = real.length === 0;
  if (sample && process.env.NODE_ENV === "production") return null;
  const list: Review[] = sample ? copy.samples : real;

  return (
    <section className="band rev" id="reviews" aria-labelledby="reviews-h">
      <div className="wrap">
        <div className="hd" data-reveal="up">
          <div>
            <h2 id="reviews-h">{copy.title}</h2>
            <p className="lede">{copy.lede}</p>
            {sample && <p className="rev-note">{copy.sampleNote}</p>}
          </div>
        </div>
      </div>
      {/* A moving strip: the list twice, scrolling left on a loop. Hovering (or tapping, or tabbing
          to) a review pauses the strip and lifts that review out. The second copy is only there to
          close the loop, so screen readers and the keyboard skip it. With reduced motion the strip
          stands still and scrolls sideways instead. */}
      <div className="rmq" data-reveal="up" style={{ "--dur": `${Math.max(list.length, 3) * 8}s` } as CSSProperties}>
        <ul className="revs">
          {[...list, ...list].map((r, i) => {
            const copyOfLoop = i >= list.length;
            return (
              <li key={i} aria-hidden={copyOfLoop || undefined}>
                <figure tabIndex={copyOfLoop ? -1 : 0}>
                  <div className="stars" role="img" aria-label={fill(copy.starsLabel, { n: r.rating })}>
                    {"★★★★★".slice(0, r.rating)}
                    <span aria-hidden="true">{"★★★★★".slice(r.rating)}</span>
                  </div>
                  <blockquote>
                    <p>{r.text}</p>
                  </blockquote>
                  <figcaption>
                    <b>
                      {r.name}
                      {sample && <span className="rev-badge">{copy.sampleBadge}</span>}
                    </b>
                    <span>
                      {r.from} · {r.ride} · {r.when}
                    </span>
                  </figcaption>
                </figure>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
