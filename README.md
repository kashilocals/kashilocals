# Kashi Locals

The Kashi Locals website, admin dashboard and partner app in one Next.js project, backed by PostgreSQL on this laptop. Sample data is loaded from JSON files in `db/seed`.

| Part | Address (dev) | Who uses it |
|---|---|---|
| Website: home, choose your ride, Ghats, Explore | http://localhost:3000/ | Visitors |
| My bookings (log in with a code sent to your email) | http://localhost:3000/account | Visitors |
| Team login → dashboard, Vendors | http://localhost:3000/admin/login → /admin, /admin/vendors | Kashi Locals team |
| Vendor login → vendor portal (Hindi by default, English switch) | http://localhost:3000/vendor/login → /vendor | Vendors (rental partners) |

Online it is the same: one domain, only the path changes (`kashilocal.in/`, `/account`, `/admin`, `/vendor`). See [DEPLOY.md](DEPLOY.md) for putting it online.

Visitors never see partners. The website only shows how many of each model are free; which partner gets a booking is decided in the dashboard.

## Run it

PostgreSQL 18 runs on this laptop (installed without admin rights) and only listens on localhost. Connection strings are in `.env.local` (not committed; it holds passwords).

```powershell
npm run db:start      # start PostgreSQL (needed after every restart of the laptop)
npm run dev           # start the site on http://localhost:3000
npm run doctor        # if something looks wrong: checks Node, packages, .env.local, the database and its data
```

First time, or to start again from the sample data:

```powershell
npm run db:setup      # create the kashi_local database and its login (once)
npm run db:migrate    # create or update tables from db/migrations
npm run db:seed       # wipe the data and load db/seed/*.json (only runs against a database on this computer)
npm run db:reset      # drop everything, migrate, seed
```

Checks:

```powershell
npm run db:check      # database rule checks
npm run api:check     # API checks (needs npm run dev running; set API_BASE for another port; changes data, so reseed after)
npm run lint
```

Production mode on this laptop: `npm run build` then `npm run start:prod` (applies migrations, then serves the built app).

`npm run db:stop` stops PostgreSQL; `npm run db:status` says whether it is running.

### Run it on another computer

The shared zip has the code only: no installed packages, no database and no passwords.

1. Install **Node.js 22.18 or newer** (the current LTS is fine) from nodejs.org.
2. Install **PostgreSQL 16 or newer** from postgresql.org/download. Remember the password you give the `postgres` user. The installer runs PostgreSQL as a service, so `npm run db:start` is not needed.
3. Unzip, open a terminal in the folder, and copy `.env.example` to `.env.local`. Put the `postgres` password in `DATABASE_ADMIN_URL` and choose any password for `kashi_app` in `DATABASE_URL`.
4. Run, in order:
   ```
   npm install
   npm run db:setup
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```
5. Open http://localhost:3000. The logins are below.
6. If something is missing (for example no area names in "Staying near", or nothing free), run `npm run doctor`: it checks each setup step and says what to fix. While testing, the website also shows a yellow banner when it can't read the database.

### Vendors

The team registers each vendor in `/admin` → **Vendors** → Register vendor: business, owner, mobile (their login), delivery areas, rental licence, UPI ID. Saving shows a **temporary PIN once**, with a message ready to send. The vendor logs in at `/vendor/login` and must choose their own 6-digit PIN first. The team adds the vendor's vehicles on the vendor's page (model, registration, plate type, net rate per day, paper expiry dates); vendors switch vehicles on or off and block dates, but don't add vehicles themselves. "Reset PIN" gives a new temporary PIN.

### Test logins (local only)

From `db/seed/users.json`, for this laptop only. A real database never gets the sample data: it is set up with `npm run db:base` and `npm run admin:create` (see DEPLOY.md).

| Who | Phone | PIN |
|---|---|---|
| Admin | 9000000001 | 246810 |
| Vendor A (at /vendor/login) | 9000000101 | 101101 |
| Vendor B (at /vendor/login) | 9000000102 | 202202 |
| Vendor C (at /vendor/login) | 9000000103 | 303303 |
| Vendor D (paused, at /vendor/login) | 9000000104 | 404404 |

### Visitor login (email code)

Visitors log in with their email address and a 6-digit code sent to it (`/api/account/code`, then `/api/account/verify`; cookie `kl_visitor`, 30 days). That proves the email is theirs, and only a logged-in visitor can send a ride request. There is no login by phone: the WhatsApp number is a contact detail typed in with each booking (and can be changed on My bookings). Their requests are listed at http://localhost:3000/account. While developing without SMTP settings, the code is printed in the `npm run dev` log and shown on the page as "Test code"; in production codes are emailed through SMTP and never shown. Limits: one code per email per 30 seconds, five an hour, 300 an hour for everyone (`OTP_MAX_PER_HOUR`), five wrong tries per code, codes last 10 minutes.

### ID documents

The Aadhaar card and driving licence uploaded with a request are kept in the database and only served to the team and to the vendor delivering it (while the booking is theirs). 30 days after every line of the request has ended (returned, settled or cancelled), the server deletes the files automatically (`purgeOldDocuments` in `src/lib/documents.ts`, started from `src/instrumentation.ts`: a minute after start, then every 6 hours). The record stays, marked "deleted", so the team still sees that the documents were checked.

## How a booking moves

1. **Visitor checks availability** (`POST /api/availability`). The search is logged in `availability_searches`, so you can count demand even when nothing is free.
2. **Visitor logs in with a code and sends a request** (`POST /api/bookings`, multipart). They can pick one vehicle or several, also of different models; each model becomes its own booking line (`bookings.request_id` links them to one row in `requests`), so every line is offered and accepted on its own and different partners can take different lines. Each trip has a pick-up and a return date **and time** (24-hour, Varanasi time; a rental day is 24 hours from the pick-up time). "Bring it to me" is charged per line as 2 × the area's one-way fare × vehicles (drop-off and collection; every area starts at ₹99 one way). With the request they upload their **Aadhaar card** and **driving licence** (PDF or a photo: JPG, PNG, HEIC, WEBP and similar, up to 5 MB each; the type is checked from the file's bytes). The request goes to the number they verified. Each line is `requested`, or `waitlisted` if nothing is free.
3. **Admin offers it to a partner** (or auto-offer does). The partner's vehicles are held for the answer window, 15 minutes by default (`vehicle_blocks`, kind `hold`).
4. **Partner accepts or declines** in the partner app. A decline or a timeout frees the hold and the request goes back to the admin (or to the next partner, with auto-offer on).
5. **The documents are checked.** The team (booking drawer) or the partner who accepted a line (partner app) opens each file and marks it verified, or rejected with a reason. The visitor sees the reason on their booking page and can upload a new copy. Files live in `request_documents` and are only served to the team and to that partner, never on a public URL.
6. **Admin confirms** and sends the visitor the WhatsApp confirmation. A booking that came with documents can't be confirmed until both are verified. The confirmation never names the partner.
7. **Partner hands over and takes back** the vehicle. The visitor pays Kashi Locals at handover (UPI to Kashi Locals' QR).
8. **Return creates a payout** (`partner_settlements`): what Kashi Locals owes the partner. Admin marks it paid and the booking becomes `settled`.

A partner can switch a vehicle off, or block dates (repair, rented at the shop), at any time. The website's free counts change at once.

## Routes

### Pages

| Route | Purpose |
|---|---|
| `/` | Home page (hero, booking card, steps, explore, social, FAQ) |
| `/rides` | Choose your ride & submit booking request (with phone/email OTP login) |
| `/ghats` | Varanasi ghats guide |
| `/explore` | Temples, food, day trips & visit planning |
| `/account` | Visitor login (OTP), edit details, view & cancel bookings |
| `/account/[code]` | Printable / PDF booking receipt & trip checklist |
| `/admin/login` | Admin team login |
| `/admin` | Admin dashboard (stages, to-dos, bookings, search, CSV export, controls, contact settings) |
| `/admin/catalog` | Manage vehicle models, daily rates (ending in 99), deposits & delivery areas |
| `/admin/insights` | 30-day revenue, commission, top models/areas & missed-demand analytics |
| `/admin/vendors` | Vendor list |
| `/admin/vendors/new` | Register a new vendor |
| `/admin/vendors/[id]` | Vendor profile, status, documents, PIN reset & vehicles |
| `/vendor/login` | Vendor (partner) login |
| `/vendor` | Vendor portal (offers, bookings, vehicles, date blocks, earnings, profile) |

**Redirects** (`next.config.ts`): `/login` → `/admin/login`, `/partner` → `/vendor`.

**Metadata / System:** `/robots.txt`, `/sitemap.xml`, custom 404 (`/_not-found`).

### Languages

The website comes in 10 languages, chosen for who visits Kashi: English, हिन्दी, বাংলা, 日本語, 한국어, Deutsch, Français, Español, עברית (right to left) and ไทย. The globe menu in the header switches language and remembers the choice in a cookie (`kl_lang`).

- Addresses stay the same in every language (`/rides`). The proxy (`src/proxy.ts`) serves them from `src/app/(site)/[lang]/...` in the visitor's chosen language, else their browser's language, else English. `/hi/rides` also works, for example in a shared link.
- English text lives in `src/content/*.json`. Each other language is one flat file, `src/content/i18n/<lang>.json`, that maps a path to its translation, e.g. `"rides.details.submit": "अनुरोध भेजें"`.
- A line missing from a translation file shows in English, so new English text is safe to add before it's translated.
- The back office, emails, WhatsApp messages and server error messages stay in English (the vendor app keeps its own English/Hindi switch).
- The translations were machine-written. Have a native speaker check them before relying on them.

### API routes

#### Public & health

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/health` | DB health / readiness check |
| `GET` | `/api/catalog` | Areas, vehicle models & public contact |
| `POST` | `/api/availability` | Live availability check (logs searches) |
| `POST` | `/api/bookings` | Create a request for one or more vehicles, with the Aadhaar card and driving licence files (multipart: `payload`, `aadhaar`, `driving_licence`) *(requires visitor login)* |

#### Visitor account & OTP (`kl_visitor` cookie)

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/account/code` | Send 6-digit OTP to phone or email |
| `POST` | `/api/account/verify` | Verify OTP & start visitor session |
| `POST` | `/api/account/logout` | Log out visitor |
| `GET`, `PATCH` | `/api/account/me` | Get visitor + bookings / update name & unverified contact |
| `POST` | `/api/account/bookings/[code]/cancel` | Cancel own booking before handover |
| `GET`, `POST` | `/api/account/bookings/[code]/documents` | Review status of own ID documents / upload one again (multipart: `kind`, `file`) |

#### Staff & vendor auth (`kl_session` cookie)

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Admin / vendor login (phone + PIN) |
| `POST` | `/api/auth/logout` | Log out |
| `GET` | `/api/auth/me` | Current logged-in staff / vendor |
| `POST` | `/api/auth/pin` | Change PIN |

#### Admin *(admin role required)*

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/admin/overview` | Dashboard overview data |
| `GET` | `/api/admin/insights` | 30-day analytics & missed-demand insights |
| `GET` | `/api/admin/catalog` | All vehicle models & delivery areas |
| `PATCH` | `/api/admin/catalog/models/[id]` | Update model pricing, deposit, condition or visibility |
| `POST` | `/api/admin/catalog/areas` | Add a new delivery area |
| `PATCH` | `/api/admin/catalog/areas/[id]` | Update area name, delivery fee, order or visibility |
| `PATCH` | `/api/admin/settings` | Update auto-offer, ranking, offer window & site contact |
| `GET` | `/api/admin/bookings/export` | Export bookings as CSV |
| `GET` | `/api/admin/bookings/[id]` | Booking detail, candidates, history, payments & settlement |
| `POST` | `/api/admin/bookings/[id]/[action]` | `offer`, `confirm`, `handover`, `return`, `cancel`, `waitlist`, `requeue` |
| `POST` | `/api/admin/bookings/[id]/email` | Resend confirmation / status email to visitor |
| `GET`, `POST` | `/api/admin/requests/[id]/documents/[kind]` | Open a visitor's `aadhaar` / `driving_licence` file / mark it `verified` or `rejected` (with reason) |
| `PATCH` | `/api/admin/partners/[id]` | Pause or resume partner |
| `POST` | `/api/admin/settlements/[id]/paid` | Mark partner payout as paid |
| `GET`, `POST` | `/api/admin/vendors` | List / register vendors |
| `GET`, `PATCH` | `/api/admin/vendors/[id]` | Get / update vendor |
| `PATCH` | `/api/admin/vendors/[id]/status` | Update vendor status |
| `POST` | `/api/admin/vendors/[id]/documents` | Mark vendor documents checked |
| `POST` | `/api/admin/vendors/[id]/pin` | Reset vendor temporary PIN |
| `POST` | `/api/admin/vendors/[id]/vehicles` | Add vehicle to vendor |
| `PATCH` | `/api/admin/vendors/[id]/vehicles/[vehicleId]` | Update vendor vehicle |

#### Vendor / Partner *(partner role required)*

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/partner/me` | Partner home data (vehicles, offers, bookings, earnings) |
| `POST` | `/api/partner/offers/[id]/[action]` | `accept` or `decline` an offer |
| `POST` | `/api/partner/bookings/[id]/[action]` | `handover` or `return` |
| `GET`, `POST` | `/api/partner/requests/[id]/documents/[kind]` | Open / verify / reject the visitor's documents, only for a request this partner accepted a line of |
| `PATCH` | `/api/partner/vehicles/[id]` | Toggle vehicle `available` / `unavailable` |
| `POST` | `/api/partner/vehicles/[id]/blocks` | Block dates (shop rental, repair, personal) |
| `DELETE` | `/api/partner/blocks/[id]` | Remove a date block |

## Database

Schema: `db/migrations/001_schema.sql` (tables) and `002_functions.sql` (availability functions and views); later files add to them (`005_requests_documents.sql`: multi-vehicle requests and visitor ID documents).

| Table | Holds |
|---|---|
| `areas` | Delivery areas and their one-way delivery fare per vehicle |
| `vehicle_models` | What visitors choose: model, price per day (must end in 99), deposit, photo |
| `partners`, `partner_delivery_areas` | Back-office rental partners and where they deliver |
| `vehicles` | Each partner's actual vehicles, net rate to the partner, paper expiry dates |
| `vehicle_blocks` | Holds, bookings, shop rentals, repairs. A database rule refuses two live blocks on one vehicle for overlapping dates, so a vehicle can't be double booked |
| `customers`, `bookings` | Visitor and request. Days and amounts are computed by the database |
| `offers` | Each time a request is offered to a partner, and the answer |
| `payments` | Rent, deposit and refunds taken from visitors |
| `partner_settlements` | What Kashi Locals owes each partner per booking |
| `app_users`, `sessions` | Team and vendor logins (PINs are hashed; `must_change_pin` after a temporary PIN) |
| `customers`, `customer_sessions`, `login_codes` | Visitor logins by one-time code (codes are hashed) |
| `settings` | Auto-offer, ranking rule, answer window, contact details |
| `events` | History of everything that happened to a booking |
| `availability_searches` | Every availability check from the website |

Useful views: `vehicle_status_now`, `partner_scorecard`, `booking_overview`.

## Sample data (JSON)

`db/seed/*.json` holds made-up areas, 6 models, 4 partners, 19 vehicles, 5 logins and 8 bookings (one at each stage). Dates such as `"+3d"` or `"-5d"` are counted from today, so the sample stays current. Edit the JSON and run `npm run db:seed` to reload.

## Folders

```
db/migrations      SQL schema, applied in order by npm run db:migrate
db/seed            JSON sample data
scripts            database start/stop, migrate/seed, and the check scripts
src/lib            server code: database, logins, availability, bookings, offers, dashboard
src/app/api        API routes (public, admin, partner)
src/app/(site)     website pages, under [lang]
src/app/(office)   /admin (dashboard, vendors) and /vendor (vendor portal), each with its own login
src/components     React components for the website and the back office
src/content        website text and photo lists (JSON)
src/content/i18n   translations of the website text, one file per language
src/i18n           language list and the code that applies translations
public/img         website photos
```

Built with Next.js 16 (App Router), React 19, TypeScript, PostgreSQL 18 (`pg`), and zod for input checks.
