/* eslint-disable @typescript-eslint/no-explicit-any -- a test script reading loosely shaped JSON answers */
// End-to-end check of the API against a running dev server, with real logins.
//   npm run dev   (in another terminal), then:   npm run api:check
// It changes data, so run npm run db:seed afterwards to get the sample data back.
// Visitor logins need the devCode the API returns while developing (never in production), and one
// code per number per 30 seconds: wait half a minute between two runs.
import "./env";

const BASE = process.env.API_BASE ?? "http://localhost:3000";
let failed = 0;
function check(ok: boolean, label: string, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${extra !== undefined && !ok ? `  ${JSON.stringify(extra).slice(0, 300)}` : ""}`);
  if (!ok) failed++;
}

type Res = { status: number; body: any; cookie?: string; type?: string | null };
async function toRes(r: Response): Promise<Res> {
  const text = await r.text();
  let parsed: any = text;
  try {
    parsed = JSON.parse(text);
  } catch {}
  const set = r.headers.get("set-cookie");
  return { status: r.status, body: parsed, cookie: set ? set.split(";")[0] : undefined, type: r.headers.get("content-type") };
}
async function call(method: string, path: string, body?: unknown, cookie?: string, origin?: string): Promise<Res> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  return toRes(await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
}
async function postForm(path: string, form: FormData, cookie?: string, origin?: string): Promise<Res> {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  return toRes(await fetch(BASE + path, { method: "POST", headers, body: form }));
}

// Tiny but real file starts: the server checks the bytes, not the name or the claimed type.
const PDF = () => new Blob([new TextEncoder().encode("%PDF-1.4\n% Kashi Locals test document\n%%EOF\n")], { type: "application/pdf" });
const JPEG = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0xff, 0xd9])], { type: "image/jpeg" });

// POST /api/bookings as the website sends it: the request as JSON plus the two ID documents.
// {model, quantity} becomes one line; pass `lines` for several models.
async function book(
  input: Record<string, any>,
  cookie?: string,
  origin?: string,
  files: { aadhaar?: Blob | null; driving_licence?: Blob | null } = {},
): Promise<Res> {
  const { model, quantity = 1, lines, ...rest } = input;
  const form = new FormData();
  form.append("payload", JSON.stringify({ ...rest, lines: lines ?? [{ model, quantity }] }));
  const aadhaar = files.aadhaar === undefined ? PDF() : files.aadhaar;
  const licence = files.driving_licence === undefined ? JPEG() : files.driving_licence;
  if (aadhaar) form.append("aadhaar", aadhaar, "aadhaar.pdf");
  if (licence) form.append("driving_licence", licence, "licence.jpg");
  return postForm("/api/bookings", form, cookie, origin);
}

const day = (n: number) => {
  const d = new Date(Date.now() + 5.5 * 3600_000);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const noPartner = (o: unknown) => !/partner|business_name|net_rate/i.test(JSON.stringify(o));

async function main() {
  // ---------------------------------------------------------------- public website
  const cat = await call("GET", "/api/catalog");
  check(cat.status === 200 && cat.body.areas.length === 9 && cat.body.models.length === 6, "catalogue: 9 areas and 6 models");
  check(noPartner(cat.body), "catalogue never mentions partners");

  const trip = { from: day(8), to: day(10), area: "assi", delivery: "delivery", quantity: 1 };
  const av1 = await call("POST", "/api/availability", trip);
  const activa1 = av1.body.models?.find((m: any) => m.model_id === "activa");
  check(av1.status === 200 && activa1?.free >= 1, "availability: activa free near Assi", av1.body);
  check(noPartner(av1.body.models), "availability never mentions partners");
  check(av1.body.days === 2, "two days from +8 to +10", av1.body.days);
  const avLate = await call("POST", "/api/availability", { ...trip, fromTime: "10:00", toTime: "13:00" });
  check(avLate.body.days === 3, "returning 3 hours after the second 24 hours counts a third day", avLate.body.days);
  const badTime = await call("POST", "/api/availability", { ...trip, to: trip.from, fromTime: "18:00", toTime: "09:00" });
  check(badTime.status === 400 && /return time/i.test(badTime.body.error), "return before pick-up on the same day is refused", badTime.body);

  const badDates = await call("POST", "/api/availability", { ...trip, from: day(5), to: day(3) });
  check(badDates.status === 400 && /return date/i.test(badDates.body.error), "return before pick-up is refused", badDates.body);
  const past = await call("POST", "/api/availability", { ...trip, from: day(-2) });
  check(past.status === 400, "a past pick-up date is refused", past.body);

  // The visitor logs in with their email; the WhatsApp number is a contact detail sent with the booking.
  const visitor = { name: "Test Visitor", whatsapp: "98765 43210", address: "Room 4, guest house on Assi Ghat Road", notes: "Test booking" };
  const EMAIL = "test.visitor@example.com";
  const anonBooking = await book({ ...trip, model: "activa", ...visitor });
  check(anonBooking.status === 401 && /log in/i.test(anonBooking.body.error), "a request without logging in is refused", anonBooking);

  // ---------------------------------------------------------------- visitor login by one-time code
  const anonMe = await call("GET", "/api/account/me");
  check(anonMe.status === 200 && anonMe.body.customer === null, "not logged in: /api/account/me has no customer", anonMe.body);
  const byPhone = await call("POST", "/api/account/code", { phone: "98765 43210" });
  check(byPhone.status === 400, "logging in by phone number is switched off (email only)", byPhone.body);
  const badEmail = await call("POST", "/api/account/code", { email: "not-an-email" });
  check(badEmail.status === 400, "a malformed email is refused", badEmail.body);
  const sent = await call("POST", "/api/account/code", { email: EMAIL });
  check(sent.status === 200 && sent.body.email === EMAIL && /^\d{6}$/.test(sent.body.devCode ?? ""), "a login code is emailed (devCode while developing)", sent.body);
  const tooSoon = await call("POST", "/api/account/code", { email: EMAIL });
  check(tooSoon.status === 429, "a second code within 30 seconds is refused", tooSoon.body);
  const otp: string = sent.body.devCode;
  const wrongOtp = otp === "000000" ? "111111" : "000000";
  const w1 = await call("POST", "/api/account/verify", { email: EMAIL, code: wrongOtp });
  check([400, 401].includes(w1.status) && /4 tries left/.test(w1.body.error) && !w1.cookie, "a wrong code is refused", w1.body);
  const w2 = await call("POST", "/api/account/verify", { email: EMAIL, code: wrongOtp });
  check([400, 401].includes(w2.status) && /3 tries left/.test(w2.body.error), "wrong tries are counted", w2.body);
  const ok = await call("POST", "/api/account/verify", { email: EMAIL, code: otp });
  check(ok.status === 200 && !!ok.cookie?.startsWith("kl_visitor=") && ok.body.customer?.email === EMAIL, "the right code logs the visitor in with a verified email", ok.body);
  const me = ok.cookie!;
  const reuse = await call("POST", "/api/account/verify", { email: EMAIL, code: otp });
  check(reuse.status === 400 && !reuse.cookie, "a code can't be used twice", reuse.body);
  const office = await call("GET", "/api/admin/overview", undefined, me);
  check(office.status === 401, "a visitor login doesn't open the dashboard", office.status);

  const noAddr = await book({ ...trip, model: "activa", ...visitor, address: "" }, me);
  check(noAddr.status === 400 && /address/i.test(noAddr.body.error), "delivery without an address is refused", noAddr.body);

  const created = await book({ ...trip, model: "activa", ...visitor }, me);
  check(created.status === 201 && /^KL-\d+$/.test(created.body.code) && created.body.status === "requested", "visitor request saved", created.body);
  check(created.body.total === 599 * 2 + 99 * 2, "total is the model price x 2 days, plus Rs 99 each way to bring it", created.body.total);
  const code = created.body.code;

  const mine = await call("GET", "/api/account/me", undefined, me);
  const listed = mine.body.bookings?.find((b: any) => b.code === code);
  check(mine.status === 200 && mine.body.customer?.name === "Test Visitor", "the visitor's name is saved from the form", mine.body.customer);
  check(!!listed && !!listed.model_name && !!listed.area_name && listed.total === 599 * 2 + 99 * 2 && typeof listed.status === "string", "My bookings lists the request with model, area and status", listed);
  check(noPartner(mine.body) && mine.body.customer?.email === EMAIL && mine.body.customer?.phone === "919876543210", "My bookings never mentions partners, and keeps the verified email and the WhatsApp number from the form", mine.body);

  const evil = await book({ ...trip, model: "activa", ...visitor }, me, "https://evil.example");
  check(evil.status === 403, "a request from another website is refused", evil.status);

  // ---------------------------------------------------------------- logins
  const anon = await call("GET", "/api/admin/overview");
  check(anon.status === 401, "dashboard needs a login", anon.status);
  const wrong = await call("POST", "/api/auth/login", { phone: "9000000001", pin: "000000" });
  check(wrong.status === 401, "wrong PIN is refused", wrong.status);
  const adminLogin = await call("POST", "/api/auth/login", { phone: "9000000001", pin: "246810" });
  check(adminLogin.status === 200 && !!adminLogin.cookie && adminLogin.body.home === "/admin", "admin logs in");
  const admin = adminLogin.cookie!;
  const logins: Record<string, string> = {};
  for (const [code, phone, pin] of [["A", "9000000101", "101101"], ["B", "9000000102", "202202"], ["C", "9000000103", "303303"]]) {
    const r = await call("POST", "/api/auth/login", { phone, pin });
    logins[code] = r.cookie!;
  }
  const partnerAsAdmin = await call("GET", "/api/admin/overview", undefined, logins.A);
  check(partnerAsAdmin.status === 403, "a partner can't open the dashboard", partnerAsAdmin.status);

  // ---------------------------------------------------------------- the booking's journey
  const ov = await call("GET", "/api/admin/overview", undefined, admin);
  const row = ov.body.bookings?.find((b: any) => b.code === code);
  check(ov.status === 200 && row?.status === "requested", "the new request is in the dashboard", ov.body.error);
  const todo = ov.body.todos?.find((t: any) => t.bookingId === row?.id && t.kind === "offer");
  check(!!todo?.suggestion, "to-do list suggests a partner for it", todo);
  check(ov.body.stages.length === 6 && ov.body.week.length === 7, "six stages and seven days of stock");
  check(ov.body.searches.today >= 1, "searches are counted", ov.body.searches);

  const det = await call("GET", `/api/admin/bookings/${row.id}`, undefined, admin);
  check(det.status === 200 && det.body.candidates.length === 4, "booking detail ranks all four partners", det.body.error);
  check(det.body.candidates.find((c: any) => c.code === "D")?.ok === false, "the paused partner can't take it");

  const offered = await call("POST", `/api/admin/bookings/${row.id}/offer`, {}, admin);
  check(offered.status === 200 && !!offered.body.partner, "offered to the best partner", offered.body);
  const winner = det.body.candidates.find((c: any) => c.ok);
  const wp = logins[winner.code];
  const other = logins[winner.code === "A" ? "B" : "A"];

  const av2 = await call("POST", "/api/availability", trip);
  const activa2 = av2.body.models.find((m: any) => m.model_id === "activa");
  check(activa2.free === activa1.free - 1, "the held vehicle drops out of the website count", { before: activa1.free, after: activa2.free });

  const again = await call("POST", `/api/admin/bookings/${row.id}/offer`, {}, admin);
  check(again.status === 409, "can't offer a booking twice", again.status);

  const meW = await call("GET", "/api/partner/me", undefined, wp);
  const offer = meW.body.offers?.find((o: any) => o.code === code);
  check(meW.status === 200 && !!offer && offer.your_share > 0, "the partner sees the request and their share", meW.body.error);
  check(!JSON.stringify(offer).includes("98765"), "the visitor's number is hidden before confirmation");
  const meO = await call("GET", "/api/partner/me", undefined, other);
  check(!meO.body.offers.some((o: any) => o.code === code), "other partners don't see it");
  const steal = await call("POST", `/api/partner/offers/${offer.id}/accept`, {}, other);
  check(steal.status === 404, "another partner can't accept it", steal.status);

  const acc = await call("POST", `/api/partner/offers/${offer.id}/accept`, {}, wp);
  check(acc.status === 200, "partner accepts", acc.body);

  // The visitor's Aadhaar and licence are checked before the ride is confirmed.
  const reqId = det.body.booking.request_id;
  const docsUrl = `/api/partner/requests/${reqId}/documents`;
  check(!!reqId && det.body.documents?.length === 2 && det.body.documents.every((d: any) => d.status === "pending"), "both ID documents are waiting to be checked", det.body.documents);
  const tooEarly = await call("POST", `/api/admin/bookings/${row.id}/confirm`, {}, admin);
  check(tooEarly.status === 409 && /verify/i.test(tooEarly.body.error), "can't confirm before the documents are verified", tooEarly.body);
  const peek = await call("GET", `${docsUrl}/aadhaar`, undefined, other);
  check(peek.status === 404, "another partner can't open the visitor's documents", peek.status);
  const view = await call("GET", `${docsUrl}/aadhaar`, undefined, wp);
  check(view.status === 200 && view.type === "application/pdf", "the accepting partner can open the Aadhaar file", { status: view.status, type: view.type });
  const pv = await call("POST", `${docsUrl}/aadhaar`, { status: "verified" }, wp);
  check(pv.status === 200, "the partner verifies the Aadhaar card", pv.body);
  const noReason = await call("POST", `/api/admin/requests/${reqId}/documents/driving_licence`, { status: "rejected" }, admin);
  check(noReason.status === 400, "rejecting needs a reason", noReason.body);
  const av = await call("POST", `/api/admin/requests/${reqId}/documents/driving_licence`, { status: "verified" }, admin);
  check(av.status === 200 && av.body.documents.every((d: any) => d.status === "verified"), "the team verifies the licence", av.body);

  const conf = await call("POST", `/api/admin/bookings/${row.id}/confirm`, {}, admin);
  check(conf.status === 200 && conf.body.status === "confirmed", "admin confirms", conf.body);
  const det2 = await call("GET", `/api/admin/bookings/${row.id}`, undefined, admin);
  const link = decodeURIComponent(det2.body.confirmationUrl ?? "");
  check(link.startsWith("https://wa.me/919876543210") && !/Partner/.test(link), "confirmation goes to the visitor and never names the partner", link.slice(0, 120));
  const meW2 = await call("GET", "/api/partner/me", undefined, wp);
  const bk = meW2.body.bookings.find((b: any) => b.code === code);
  check(bk?.customer_whatsapp === "919876543210", "after confirmation the partner sees the visitor's WhatsApp");

  // Partner blocks a repair over the booked days: refused. On free days: fine.
  const myVeh = meW2.body.vehicles.find((v: any) => bk.vehicles.includes(v.registration_no));
  const clash = await call("POST", `/api/partner/vehicles/${myVeh.id}/blocks`, { kind: "repair", from: day(9), to: day(9) }, wp);
  check(clash.status === 409, "a repair over booked days is refused", clash.body);
  const blk = await call("POST", `/api/partner/vehicles/${myVeh.id}/blocks`, { kind: "shop_rental", from: day(20), to: day(21) }, wp);
  check(blk.status === 201, "a shop rental on free days is saved", blk.body);
  const del = await call("DELETE", `/api/partner/blocks/${blk.body.id}`, undefined, wp);
  check(del.status === 200, "and can be removed", del.body);

  const early = await call("POST", `/api/partner/bookings/${row.id}/return`, {}, wp);
  check(early.status === 409, "can't return before handover", early.status);
  const ho = await call("POST", `/api/partner/bookings/${row.id}/handover`, {}, wp);
  const rt = await call("POST", `/api/partner/bookings/${row.id}/return`, {}, wp);
  check(ho.status === 200 && rt.status === 200, "partner hands over and takes it back");
  const ov2 = await call("GET", "/api/admin/overview", undefined, admin);
  const pay = ov2.body.todos.find((t: any) => t.kind === "payout" && t.bookingId === row.id);
  check(!!pay && pay.amount > 0 && pay.amount < 599 * 2, "a payout to the partner is due, less than the visitor paid", pay);
  const paid = await call("POST", `/api/admin/settlements/${pay.settlementId}/paid`, { reference: "TEST-UTR" }, admin);
  const det3 = await call("GET", `/api/admin/bookings/${row.id}`, undefined, admin);
  check(paid.status === 200 && det3.body.booking.status === "settled", "payout marked paid, booking settled");
  check(det3.body.history.length >= 6, "every step is in the history", det3.body.history.map((h: any) => h.action));

  // ---------------------------------------------------------------- vehicle switch, decline, pause, auto-offer
  const jupiterTrip = { from: day(12), to: day(13), area: "godowlia", delivery: "pickup", quantity: 1 };
  const j1 = (await call("POST", "/api/availability", jupiterTrip)).body.models.find((m: any) => m.model_id === "jupiter").free;
  const meB = await call("GET", "/api/partner/me", undefined, logins.B);
  const bJup = meB.body.vehicles.find((v: any) => v.model_id === "jupiter");
  await call("PATCH", `/api/partner/vehicles/${bJup.id}`, { status: "unavailable" }, logins.B);
  const j2 = (await call("POST", "/api/availability", jupiterTrip)).body.models.find((m: any) => m.model_id === "jupiter").free;
  await call("PATCH", `/api/partner/vehicles/${bJup.id}`, { status: "available" }, logins.B);
  const j3 = (await call("POST", "/api/availability", jupiterTrip)).body.models.find((m: any) => m.model_id === "jupiter").free;
  check(j2 === j1 - 1 && j3 === j1, "one tap in the partner app changes the website count", { j1, j2, j3 });

  const second = await book({ ...jupiterTrip, model: "jupiter", ...visitor, address: "" }, me);
  const ov3 = await call("GET", "/api/admin/overview", undefined, admin);
  const r2 = ov3.body.bookings.find((b: any) => b.code === second.body.code);
  const o2 = await call("POST", `/api/admin/bookings/${r2.id}/offer`, { partnerId: 2 }, admin);
  check(o2.status === 200 && o2.body.partner === "Partner B Bikes", "admin can pick the partner by hand", o2.body);
  const offB = (await call("GET", "/api/partner/me", undefined, logins.B)).body.offers.find((o: any) => o.code === second.body.code);
  const dec = await call("POST", `/api/partner/offers/${offB.id}/decline`, { reason: "Test" }, logins.B);
  const det4 = await call("GET", `/api/admin/bookings/${r2.id}`, undefined, admin);
  check(dec.status === 200 && det4.body.booking.status === "requested", "declined: back in the queue");
  check(det4.body.candidates.find((c: any) => c.code === "B").ok === false, "the partner who declined is skipped next time");

  const o3 = await call("POST", `/api/admin/bookings/${r2.id}/offer`, { partnerId: 1 }, admin);
  const pause = await call("PATCH", "/api/admin/partners/1", { status: "paused", reason: "Test pause" }, admin);
  const det5 = await call("GET", `/api/admin/bookings/${r2.id}`, undefined, admin);
  check(o3.status === 200 && pause.body.requeued >= 1 && det5.body.booking.status === "requested", "pausing a partner pulls back their offers", { o3: o3.body, pause: pause.body });
  await call("PATCH", "/api/admin/partners/1", { status: "live" }, admin);

  await call("PATCH", "/api/admin/settings", { auto_offer: true }, admin);
  const det6 = await call("GET", `/api/admin/bookings/${r2.id}`, undefined, admin);
  check(det6.body.booking.status === "offered", "turning on auto-offer sends waiting requests out", det6.body.booking.status);
  const cancel = await call("POST", `/api/admin/bookings/${r2.id}/cancel`, { reason: "Test" }, admin);
  const j4 = (await call("POST", "/api/availability", jupiterTrip)).body.models.find((m: any) => m.model_id === "jupiter").free;
  check(cancel.status === 200 && j4 === j1, "cancelling frees the held vehicle", { j1, j4 });
  const s = await call("PATCH", "/api/admin/settings", { auto_offer: false }, admin);
  check(s.body.settings.auto_offer === false, "auto-offer switched back off");

  // ---------------------------------------------------------------- several vehicles, and documents
  const multiTrip = { from: day(15), to: day(16), area: "godowlia", delivery: "pickup", ...visitor, address: "" };
  const multi = await book({ ...multiTrip, lines: [{ model: "jupiter", quantity: 1 }, { model: "activa", quantity: 2 }] }, me);
  const ml = multi.body.lines ?? [];
  check(multi.status === 201 && ml.length === 2 && ml.every((l: any) => /^KL-\d+$/.test(l.code)), "one request for two models makes two booking lines", multi.body);
  const dup = await book({ ...multiTrip, lines: [{ model: "jupiter", quantity: 1 }, { model: "jupiter", quantity: 1 }] }, me);
  check(dup.status === 400, "the same model twice in one request is refused", dup.body);
  const noDoc = await book({ ...multiTrip, model: "jupiter" }, me, undefined, { driving_licence: null });
  check(noDoc.status === 400 && /licence/i.test(noDoc.body.error), "a request without the driving licence is refused", noDoc.body);
  const notDoc = await book({ ...multiTrip, model: "jupiter" }, me, undefined, { aadhaar: new Blob(["just text"], { type: "image/png" }) });
  check(notDoc.status === 400 && /Aadhaar/i.test(notDoc.body.error), "a file that isn't a PDF or photo is refused, whatever it claims", notDoc.body);

  const ovM = await call("GET", "/api/admin/overview", undefined, admin);
  const mRow = ovM.body.bookings?.find((b: any) => b.code === ml[0]?.code);
  const mSib = ovM.body.bookings?.find((b: any) => b.code === ml[1]?.code);
  check(!!mRow && mRow.request_id === mSib?.request_id && mRow.documents_required, "both lines share one request and its documents", { mRow, mSib });
  const rej = await call("POST", `/api/admin/requests/${mRow.request_id}/documents/aadhaar`, { status: "rejected", reason: "Photo is blurry" }, admin);
  const vDocs = await call("GET", `/api/account/bookings/${ml[1].code}/documents`, undefined, me);
  check(rej.status === 200 && vDocs.body.documents?.find((d: any) => d.kind === "aadhaar")?.reject_reason === "Photo is blurry", "the visitor sees why a document was rejected", vDocs.body);
  const reForm = new FormData();
  reForm.append("kind", "aadhaar");
  reForm.append("file", JPEG(), "aadhaar-clear.jpg");
  const re = await postForm(`/api/account/bookings/${ml[0].code}/documents`, reForm, me);
  check(re.status === 200 && re.body.documents?.find((d: any) => d.kind === "aadhaar")?.status === "pending", "the visitor uploads it again and it's back to be checked", re.body);
  for (const l of ml) {
    const r = ovM.body.bookings.find((b: any) => b.code === l.code);
    if (r) await call("POST", `/api/admin/bookings/${r.id}/cancel`, { reason: "Test" }, admin);
  }

  const out = await call("POST", "/api/auth/logout", {}, admin);
  const after = await call("GET", "/api/admin/overview", undefined, admin);
  check(out.status === 200 && after.status === 401, "logging out ends the session");

  const confirmedForVisitor = (await call("GET", "/api/account/me", undefined, me)).body.bookings?.find((b: any) => b.code === code);
  check(confirmedForVisitor?.stage === "done" && noPartner(confirmedForVisitor), "the visitor sees the finished ride as completed", confirmedForVisitor);
  const vOut = await call("POST", "/api/account/logout", {}, me);
  const vAfter = await call("GET", "/api/account/me", undefined, me);
  const vBook = await book({ ...trip, model: "activa", ...visitor }, me);
  check(vOut.status === 200 && vAfter.body.customer === null && vBook.status === 401, "visitor log out ends their session");

  console.log(failed ? `\n${failed} check(s) failed` : "\nAll API checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
