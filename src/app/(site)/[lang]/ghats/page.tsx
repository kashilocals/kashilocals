/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
import type { Metadata } from "next";
import { Suspense } from "react";
import { asLang, getContent } from "@/i18n/content";
import { PhotoCredit } from "@/components/site/Credits";
import { img } from "@/components/site/format";
import { JumpNav } from "@/components/site/guide/JumpNav";
import { PageReady } from "@/components/site/Motion";
import { PhotoViewer } from "@/components/site/guide/PhotoViewer";

export async function generateMetadata({ params }: PageProps<"/[lang]/ghats">): Promise<Metadata> {
  const { ghats } = getContent(asLang((await params).lang));
  return { title: ghats.metaTitle, description: ghats.metaDescription };
}

// A rider's field guide to the riverfront: one plate per ghat, south to north. All content comes
// from content/ghats.json; the page is fully prerendered.
// The language comes from the address (/hi/...), which the proxy fills in, so it is read inside
// Suspense: the layout's header and footer show at once on a client-side navigation, and the
// prerendered page for each language streams in.
export default function GhatsPage({ params }: PageProps<"/[lang]/ghats">) {
  return (
    <Suspense fallback={<main className="p-ghats" />}>
      <Ghats params={params} />
    </Suspense>
  );
}

async function Ghats({ params }: { params: PageProps<"/[lang]/ghats">["params"] }) {
  const { ghats } = getContent(asLang((await params).lang));
  const list = ghats.ghats;
  const h = ghats.headings;
  return (
    <main className="p-ghats">
      <JumpNav
        label={ghats.jumpLabel}
        links={list.map((g) => ({ label: g.name.replace(" Ghat", ""), href: `#${g.id}` }))}
      />
      <section className="intro">
        <div className="in">
          <div>
            <h1>{ghats.title}</h1>
            <p>{ghats.intro}</p>
          </div>
          <div className="legend">
            <b>{ghats.legend.title}</b>
            {ghats.legend.text}
          </div>
        </div>
      </section>

      <div className="plates">
        {list.map((g, i) => (
          <article className="plate" id={g.id} key={g.id} aria-labelledby={`h-${g.id}`} data-reveal="up">
            <figure>
              <img src={img(g.image)} alt={g.name} loading={i > 1 ? "lazy" : undefined} />
              <button type="button" className="zoom" data-view={i} aria-label={`${ghats.viewer.open}: ${g.name}`}>
                <span aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                  </svg>
                </span>
              </button>
              <span className="num">
                {i + 1} / {list.length}
              </span>
              <PhotoCredit image={g.image} />
            </figure>
            <div className="txt">
              <h2 id={`h-${g.id}`}>{g.name}</h2>
              <p className="hook">{g.hook}</p>
              <p>{g.history}</p>
              <div className="cols">
                <div>
                  <h3>{h.explore}</h3>
                  <ul>
                    {g.explore.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3>{h.food}</h3>
                  <ul>
                    {g.food.map((f) => (
                      <li key={f.name}>
                        <b>{f.name}</b>: {f.text}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3>{h.nearby}</h3>
                  <ul>
                    {g.nearby.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3>{h.tip}</h3>
                  <ul>
                    <li>{g.tip}</li>
                  </ul>
                </div>
              </div>
              <dl className="ridebox">
                <div>
                  <dt>{h.bestTime}</dt>
                  <dd>{g.bestTime}</dd>
                </div>
                <div className="wide">
                  <dt>{h.ride}</dt>
                  <dd>{g.ride}</dd>
                </div>
              </dl>
              <div className="nav2">
                {i > 0 ? <a href={`#${list[i - 1].id}`}>← {list[i - 1].name}</a> : <span />}
                {i < list.length - 1 && <a href={`#${list[i + 1].id}`}>{list[i + 1].name} →</a>}
              </div>
            </div>
          </article>
        ))}
      </div>
      <p className="fine srcnote">{ghats.sourceNote}</p>
      <PhotoViewer photos={list.map((g) => ({ image: g.image, title: g.name }))} copy={ghats.viewer} />
      <PageReady />
    </main>
  );
}