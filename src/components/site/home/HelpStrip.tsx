import type home from "@/content/home.json";
import type { Contact } from "../format";
import { ChatIcon } from "../icons";

type Help = (typeof home)["help"];

// "Local help on WhatsApp". Once a WhatsApp number is set in the back office the button opens a
// chat; until then it points to the booking card, as on the static site.
export function HelpStrip({ help, contact }: { help: Help; contact: Contact }) {
  const wa = contact.whatsapp.replace(/\D/g, "");
  return (
    <div className="wa" id="help">
      <span className="wa-ic" aria-hidden="true">
        <ChatIcon />
      </span>
      <div>
        <b>{help.title}</b>
        <p>{help.text}</p>
        <small>{wa ? help.noteWithNumber : help.noteWithoutNumber}</small>
      </div>
      {wa ? (
        <a className="btn" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">
          {help.chatButton}
        </a>
      ) : (
        <a className="btn" href="#book">
          {help.bookButton}
        </a>
      )}
    </div>
  );
}
