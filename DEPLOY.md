# Putting Kashi Locals online

## One address for everyone

The whole product is one server on one domain. Only the path after the domain changes:

| Address | Who | What |
|---|---|---|
| `kashilocal.in/` | Visitors | Website: home, choose your ride, Ghats, Explore |
| `kashilocal.in/account` | Visitors | Log in with a one-time code; their bookings |
| `kashilocal.in/admin/login` → `/admin` | Kashi Locals team | Dashboard, vendors, bookings, payouts |
| `kashilocal.in/vendor/login` → `/vendor` | Vendors | Today's requests, vehicles, bookings, earnings, profile |

The website never links to `/admin` or `/vendor`; the team and vendors are given those addresses directly. Each login page only lets in its own kind of user, and the browser keeps visitor and staff logins separate.

## What a host needs

This is not a set of static files: the pages read and write the database on every request. So the host must run:

1. **Node.js 22** for the server (`npm run build` makes a self-contained server in `.next/standalone`), and
2. **PostgreSQL 16 or newer** for the data.

Static-only hosts (Cloudflare Pages, Netlify drop, GitHub Pages) can't run it. The old Cloudflare upload zip is the earlier static website, not this app.

## Option A: Render (recommended for the pilot, about ₹1,800 a month)

The folder has a `render.yaml` blueprint: one web service plus one PostgreSQL database, in Singapore.

1. Put this folder in a **private** GitHub repository (without `.env.local`; `.gitignore` already leaves it out).
2. In Render: **New → Blueprint**, pick the repository, accept. Render builds it (`npm ci && npm run build`) and starts it (`npm run start:prod`, which applies new database migrations first).
3. When it is live, open the web service's **Shell** and run once:
   ```
   node scripts/prod-setup.mjs base
   node scripts/prod-setup.mjs admin 9XXXXXXXXX "Your name"
   ```
   The first adds the areas, vehicle models and settings (no test data). The second creates your team login and prints a temporary PIN once; you choose your own PIN at `/admin/login`. Run it for each team member.
4. In `/admin` → **Vendors**, register each vendor and their vehicles. Each vendor gets a temporary PIN to send them.
5. **Custom domain:** web service → Settings → Custom Domains → add `kashilocal.in` and `www.kashilocal.in`, then add the DNS records Render shows at your domain registrar. HTTPS is automatic.
6. Updates: push to GitHub; Render rebuilds and redeploys by itself.

## Option B: any server with Node 22 (AWS Lightsail, a VPS)

Use the publish zip (`Kashi Locals app (publish).zip`): it is the built, self-contained server. No `npm install` needed.

```
unzip "Kashi Locals app (publish).zip" && cd kashi-local-server
export DATABASE_URL="postgres://USER:PASSWORD@HOST:5432/kashi_local?sslmode=require"
export NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
node scripts/migrate.mjs
node scripts/prod-setup.mjs base
node scripts/prod-setup.mjs admin 9XXXXXXXXX "Your name"
node server.js
```

Keep it running with a process manager (`pm2 start server.js` or a systemd service) and put Caddy or nginx in front for HTTPS on your domain. After an update, replace the folder, run `node scripts/migrate.mjs`, restart.

## Option C: Docker

`docker build -t kashi-local .` then `docker run -p 3000:3000 -e DATABASE_URL=... -e OTP_SENDER=... kashi-local`. The container applies migrations on start.

## Settings (environment variables)

| Name | Needed | What |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection. Hosted databases outside the host's private network usually need `?sslmode=require` at the end. |
| `NODE_ENV` | Yes | `production` |
| `OTP_SENDER` | For phone login | The SMS/WhatsApp service that sends visitor phone login codes. Until one is set, phone login is switched off in production (visitors can still use email OTP when SMTP is set). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | For email | Defaults to Gmail SMTP (`smtp.gmail.com`, `587`, `false`). |
| `SMTP_USER`, `SMTP_PASS` | For email | Your Gmail address and a 16-character Google **App Password** (requires 2-Step Verification). Enables Email OTP login and booking emails. |
| `SMTP_FROM` | Optional | Display sender, e.g. `"Kashi Locals <you@gmail.com>"`. |
| `SMTP_REPLY_TO` | Optional | Reply-to address for emails. |
| `ADMIN_NOTIFY_EMAIL` | Optional | Team email to notify on every new website booking. |
| `APP_URL` | Optional | Public site origin for links inside emails (e.g. `https://kashilocal.in`). |
| `EMAIL_OTP_SENDER` | Optional | Defaults to `smtp` automatically when `SMTP_USER` and `SMTP_PASS` are set. |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | For WhatsApp API | Meta WhatsApp Business Cloud API credentials (auto-enables `OTP_SENDER=whatsapp`). |
| `WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_BOOKING_TEMPLATE`, `WHATSAPP_TEMPLATE_LANG` | Optional | Approved Meta template names for initiating OTPs and booking confirmations outside the 24h window. |
| `PORT`, `HOSTNAME` | Depends on host | Render and Docker set these. |

Passwords go only in the host's environment settings, never in files in the zip or repository.

## Before the first real visitor

- [ ] Choose and connect the login-code provider (`OTP_SENDER`). India: SMS needs DLT registration (takes days); WhatsApp authentication messages need a WhatsApp Business account.
- [ ] Put the business WhatsApp number, Instagram, Facebook and email in the settings so the site's buttons work.
- [ ] Create the team logins with `prod-setup.mjs admin`; never load `db/seed/users.json` or the sample bookings (`npm run db:seed`) on the real database.
- [ ] Register real vendors and vehicles in `/admin` → Vendors.
- [ ] Turn on daily database backups (Render: paid database plans include them).
- [ ] Try one booking end to end on a phone.
