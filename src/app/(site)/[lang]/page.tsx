/* eslint-disable @next/next/no-img-element -- plain <img> by choice: the photos in public/img are already sized for the web */
import { Suspense } from "react";
import { asLang, getContent } from "@/i18n/content";
import { getAreas, getContact } from "@/components/site/data";
import { EMPTY_CONTACT, img } from "@/components/site/format";
import { STEP_ICONS } from "@/components/site/icons";
import { BookingCard } from "@/components/site/home/BookingCard";
import { GuideTiles } from "@/components/site/home/GuideTiles";
import { HelpStrip } from "@/components/site/home/HelpStrip";
import { HeroSlides } from "@/components/site/home/HeroSlides";
import { PhoneBar } from "@/components/site/home/PhoneBar";
import { PageReady } from "@/components/site/Motion";
import { Reviews } from "@/components/site/home/Reviews";
import { SocialCards } from "@/components/site/Social";
import Link from "next/link";

// Landing page, in the static site's order: hero slideshow with the booking card, three steps with
// the WhatsApp strip, What riders say, More of Kashi, Follow Kashi on two wheels, Good to know.
// The shell is prerendered; the areas and contact details stream in from the database per request.
// The language comes from the address (/hi/...), which the proxy fills in, so it is read inside
// Suspense: the layout's header and footer show at once on a client-side navigation, and the
// prerendered page for each language streams in.
export default function HomePage({ params }: PageProps<"/[lang]">) {
  return (
    <Suspense fallback={<main className="p-home" />}>
      <Home params={params} />
    </Suspense>
  );
}

async function Home({ params }: { params: PageProps<"/[lang]">["params"] }) {
  const { home, site } = getContent(asLang((await params).lang));
  return (
    <main className="p-home">
      <HeroSlides hero={home.hero} slides={home.slides} />

      <div id="book">
        <Suspense fallback={<BookingCard copy={home.booking} areas={[]} />}>
          <LiveBookingCard copy={home.booking} />
        </Suspense>
      </div>

      <section className="band" id="how" aria-labelledby="how-h">
        <div className="wrap">
          <div className="hd" data-reveal="up">
            <div>
              <h2 id="how-h">{home.steps.title}</h2>
              <p className="lede">{home.steps.lede}</p>
            </div>
          </div>
          <ol className="steps" data-reveal="stagger">
            {home.steps.items.map((s) => (
              <li key={s.title}>
                <div className="ic">{STEP_ICONS[s.icon]}</div>
                <b>{s.title}</b>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
          <Suspense fallback={<HelpStrip help={home.help} contact={EMPTY_CONTACT} />}>
            <LiveHelpStrip help={home.help} />
          </Suspense>
        </div>
      </section>

      <Reviews copy={home.reviews} />

      <section className="band wat" id="explore" aria-labelledby="explore-h">
        <div className="wrap">
          <div className="hd" data-reveal="up">
            <div>
              <h2 id="explore-h">{home.explore.title}</h2>
              <p className="lede">{home.explore.lede}</p>
            </div>
            <Link className="more" href={home.explore.moreHref}>
              {home.explore.moreLabel} <i>→</i>
            </Link>
          </div>
          <GuideTiles explore={home.explore} />
        </div>
      </section>

      <section className="band wat2" id="follow" aria-labelledby="follow-h">
        <div className="wrap social">
          <div data-reveal="up">
            <h2 id="follow-h">{home.follow.title}</h2>
            <p className="lede">{home.follow.lede}</p>
            <Suspense fallback={<SocialCards contact={EMPTY_CONTACT} social={site.social} />}>
              <LiveSocialCards social={site.social} />
            </Suspense>
          </div>
          <div className="mosaic" data-reveal="up">
            {home.follow.mosaic.map((k) => (
              <figure key={k}>
                <img src={img(k)} alt="" loading="lazy" />
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="band faqband" id="faq" aria-labelledby="faq-h">
        <div className="wrap faq">
          <div data-reveal="up">
            <h2 id="faq-h">{home.faq.title}</h2>
            <p className="lede">{home.faq.lede}</p>
          </div>
          <div data-reveal="stagger">
            {home.faq.items.map((f, i) => (
              <details key={f.q} className="q" open={i === 0}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PhoneBar label={home.phoneBar} />
      <PageReady />
    </main>
  );
}

type Home = ReturnType<typeof getContent>["home"];

async function LiveBookingCard({ copy }: { copy: Home["booking"] }) {
  return <BookingCard copy={copy} areas={await getAreas()} />;
}

async function LiveHelpStrip({ help }: { help: Home["help"] }) {
  return <HelpStrip help={help} contact={await getContact()} />;
}

async function LiveSocialCards({ social }: { social: ReturnType<typeof getContent>["site"]["social"] }) {
  return <SocialCards contact={await getContact()} social={social} />;
}
