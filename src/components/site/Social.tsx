import type site from "@/content/site.json";
import { socialLink, type Contact } from "./format";
import { SOCIAL_ICONS } from "./icons";

type Social = (typeof site)["social"];

const external = (key: string) => (key === "email" ? {} : { target: "_blank", rel: "noopener noreferrer" });

// Instagram, Facebook and email cards for "Follow Kashi on two wheels". Until an account exists in
// the settings, its card says "Coming soon" and is not a link.
export function SocialCards({ contact, social }: { contact: Contact; social: Social }) {
  return (
    <div className="soc">
      {social.items.map(({ key, label }) => {
        const link = socialLink(key, contact);
        const body = (
          <>
            {SOCIAL_ICONS[key]}
            <span>
              {label}
              <small>{link ? link.text : social.comingSoon}</small>
            </span>
          </>
        );
        return link ? (
          <a key={key} className="si" href={link.href} {...external(key)}>
            {body}
          </a>
        ) : (
          <span key={key} className="si">
            {body}
          </span>
        );
      })}
    </div>
  );
}

// Round icon links in the footer.
export function SocialIcons({ contact, social }: { contact: Contact; social: Social }) {
  return (
    <div className="fsoc">
      {social.items.map(({ key, label }) => {
        const link = socialLink(key, contact);
        if (!link) {
          const soon = `${label} (${social.comingSoon.toLowerCase()})`;
          return (
            <span key={key} role="img" aria-label={soon} title={soon}>
              {SOCIAL_ICONS[key]}
            </span>
          );
        }
        return (
          <a key={key} href={link.href} aria-label={label} title={label} {...external(key)}>
            {SOCIAL_ICONS[key]}
          </a>
        );
      })}
    </div>
  );
}
