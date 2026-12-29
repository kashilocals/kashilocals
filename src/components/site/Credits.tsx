import { creditFor, type Credit } from "./format";

const shortSource = (c: Credit) => (c.source !== "Wikimedia Commons" ? c.source : c.license);

// "Photo: author · licence" on top of a picture, linking to the original, as on the static site.
export function PhotoCredit({ image }: { image: string | null | undefined }) {
  const c = creditFor(image);
  if (!c) return null;
  return (
    <a className="cr" href={c.url} target="_blank" rel="noopener noreferrer" title={c.title}>
      Photo: {c.author} · {shortSource(c)}
    </a>
  );
}

export function CreditsList({ credits }: { credits: Credit[] }) {
  return (
    <ol>
      {credits.map((c) => (
        <li key={c.url}>
          <a href={c.url} target="_blank" rel="noopener noreferrer">
            {c.title}
          </a>{" "}
          by {c.author}, {c.license}, via {c.source}
        </li>
      ))}
    </ol>
  );
}
