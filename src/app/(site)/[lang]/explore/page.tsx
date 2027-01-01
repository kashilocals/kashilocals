/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { asLang, getContent } from "@/i18n/content";
import { monthIST } from "@/components/site/data";
import { img } from "@/components/site/format";
import { JumpNav } from "@/components/site/guide/JumpNav";
import { PageReady } from "@/components/site/Motion";
import { ThingsToDo } from "@/components/site/guide/ThingsToDo";

type Explore = ReturnType<typeof getContent>["explore"];

export async function generateMetadata({ params }: PageProps<"/[lang]/explore">): Promise<Metadata> {
  const { explore } = getContent(asLang((await params).lang));
  return { title: explore.metaTitle, description: explore.metaDescription };
}

// The short local guide. Everything comes from content/explore.json; the parts that depend on
// the month in Varanasi (today's timings, what's in season, the outlined month) are worked out
// per request and stream into the prerendered page.
// The language comes from the address (/hi/...), which the proxy fills in, so it is read inside
// Suspense: the layout's header and footer show at once on a client-side navigation, and the
// prerendered page for each language streams in.
export default function ExplorePage({ params }: PageProps<"/[lang]/explore">) {
  return (
    <Suspense fallback={<main className="p-explore" />}>
      <Explore params={params} />
    </Suspense>
  );
}

async function Explore({ params }: { params: PageProps<"/[lang]/explore">["params"] }) {
  const { explore } = getContent(asLang((await params).lang));
  const { intro, temples, experiences, food, trips, plan, cta } = explore;
  return (
    <main className="p-explore">
      <JumpNav label={explore.jump.label} links={explore.jump.links} />

      <section className="band intro" id="today" aria-labelledby="explore-h1">
        <div className="wrap">
          <figure className="banner">
            <img src={img(intro.banner.image)} alt={intro.banner.alt} />
          </figure>
          <h1 id="explore-h1">{intro.title}</h1>
          <p className="lede">{intro.lede}</p>
          <Suspense fallback={<Today explore={explore} month={null} />}>
            <LiveToday explore={explore} />
          </Suspense>
        </div>
      </section>

      <section className="band" id="temples" aria-labelledby="temples-h">
        <div className="wrap">
          <div className="hd" data-reveal="up">
            <h2 id="temples-h">{temples.title}</h2>
            <p className="lede">{temples.lede}</p>
          </div>
          <div className="grid4" data-reveal="stagger">
            {temples.items.map((t) => (
              <article className="card" key={t.name}>
                <h3>{t.name}</h3>
                <p>{t.text}</p>
                <p className="hrs">
                  {temples.hoursLabel}
                  <b>{t.hours}</b>
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="band" id="experiences" aria-labelledby="xp-h">
        <div className="wrap">
          <div className="hd" data-reveal="up">
            <h2 id="xp-h">{experiences.title}</h2>
            <p className="lede">{experiences.lede}</p>
          </div>
          <ThingsToDo data={experiences} />
        </div>
      </section>

      <section className="band" id="food" aria-labelledby="food-h">
        <div className="wrap board">
          <div data-reveal="up">
            <h2 id="food-h">{food.title}</h2>
            <p className="lede">{food.lede}</p>
          </div>
          <Suspense fallback={<FoodMenu explore={explore} month={null} />}>
            <LiveFoodMenu explore={explore} />
          </Suspense>
        </div>
      </section>

      <section className="band" id="trips" aria-labelledby="trips-h">
        <div className="wrap">
          <div className="hd" data-reveal="up">
            <h2 id="trips-h">{trips.title}</h2>
            <p className="lede">{trips.lede}</p>
          </div>
          <div className="routes" data-reveal="stagger">
            {trips.routes.map((r) => (
              <article className="route" key={r.title}>
                <div className="rh">
                  <h3>{r.title}</h3>
                  <span>{r.distance}</span>
                </div>
                <div className="stops">
                  {r.stops.map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
                <p>{r.note}</p>
              </article>
            ))}
          </div>
          <div className="tbl" data-reveal="up">
            <table className="stack">
              <thead>
                <tr>
                  <th>{trips.columns.place}</th>
                  <th className="n">{trips.columns.distance}</th>
                  <th className="n">{trips.columns.time}</th>
                  <th>{trips.columns.why}</th>
                  <th>{trips.columns.ride}</th>
                </tr>
              </thead>
              <tbody>
                {trips.table.map((t) => (
                  <tr key={t.place}>
                    <td data-l={trips.columns.place}>
                      <b>{t.place}</b>
                    </td>
                    <td className="n" data-l={trips.columns.distance}>
                      {t.km} km
                    </td>
                    <td className="n" data-l={trips.columns.time}>
                      {t.time}
                    </td>
                    <td data-l={trips.columns.why}>{t.why}</td>
                    <td data-l={trips.columns.ride}>{t.ride}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="band" id="plan" aria-labelledby="plan-h">
        <div className="wrap">
          <div className="hd" data-reveal="up">
            <h2 id="plan-h">{plan.title}</h2>
            <p className="lede">{plan.lede}</p>
          </div>
          <Suspense fallback={<Months explore={explore} month={null} />}>
            <LiveMonths explore={explore} />
          </Suspense>
          <div className="key">
            {plan.key.map((k) => (
              <span key={k.rating}>
                <i className={`c${k.rating}`} />
                {k.label}
              </span>
            ))}
          </div>
          <div className="fest" data-reveal="stagger">
            {plan.festivals.map((f) => (
              <div key={f.name}>
                <b>{f.name}</b>
                <span>
                  {f.when} · {f.text}
                </span>
              </div>
            ))}
          </div>
          <div className="plan3" data-reveal="stagger">
            {plan.cards.map((c) => (
              <div className="card" key={c.title}>
                <h3>{c.title}</h3>
                <ul>
                  {c.items.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="band" aria-labelledby="cta-h">
        <div className="wrap cta" data-reveal="up">
          <div>
            <h2 id="cta-h">{cta.title}</h2>
            <p className="lede">{cta.text}</p>
          </div>
          <Link className="btn" href={cta.href}>
            {cta.button}
          </Link>
        </div>
      </section>

      <section className="band srcnote" aria-label={explore.sourceNoteLabel}>
        <p className="wrap fine">{explore.sourceNote}</p>
      </section>
      <PageReady />
    </main>
  );
}

// ---- parts that depend on the month in Varanasi

function Today({ explore, month }: { explore: Explore; month: number | null }) {
  const t = explore.today;
  const season = month === null ? null : t.seasonByMonth[month];
  const values =
    month === null || season === null
      ? t.labels.map(() => t.fallback)
      : [t.aarti[season], t.subah[season], t.eatByMonth[month], t.monthNote[month]];
  return (
    <dl className="today">
      {t.labels.map((label, i) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{values[i]}</dd>
        </div>
      ))}
    </dl>
  );
}

function FoodMenu({ explore, month }: { explore: Explore; month: number | null }) {
  const { food } = explore;
  const winter = month !== null && food.winterMonths.includes(month);
  return (
    <div className="menu" data-reveal="stagger">
      {food.items.map((f) => {
        const seasonal = "winterOnly" in f && f.winterOnly;
        const cls = seasonal && month !== null ? (winter ? "live" : "off") : undefined;
        return (
          <div className="dish" key={f.name}>
            <b>{f.name}</b>
            <em className={cls}>
              {f.season}
              {seasonal && winter ? food.nowSuffix : ""}
            </em>
            <span>{f.where}</span>
          </div>
        );
      })}
    </div>
  );
}

function Months({ explore, month }: { explore: Explore; month: number | null }) {
  return (
    <div className="months" data-reveal="stagger">
      {explore.plan.months.map((m, i) => (
        <div key={m.name} className={`mo c${m.rating}${i === month ? " now" : ""}`} aria-current={i === month ? "date" : undefined}>
          <b>{m.name}</b>
          <span className="t">
            {m.high}° / {m.low}°
          </span>
        </div>
      ))}
    </div>
  );
}

async function LiveToday({ explore }: { explore: Explore }) {
  return <Today explore={explore} month={await monthIST()} />;
}
async function LiveFoodMenu({ explore }: { explore: Explore }) {
  return <FoodMenu explore={explore} month={await monthIST()} />;
}
async function LiveMonths({ explore }: { explore: Explore }) {
  return <Months explore={explore} month={await monthIST()} />;
}