import { z } from "zod";

// Input rules for everything the API accepts. Dates are 'YYYY-MM-DD'.
export const isoDate = z.iso.date({ message: "Use a date like 2027-01-18" });
const phone10 = z
  .string()
  .transform((s) => s.replace(/\D/g, ""))
  .pipe(z.string().regex(/^\d{10}$/, "Enter a 10-digit mobile number"));

// WhatsApp numbers are stored as digits with the country code. A bare 10-digit Indian
// mobile gets 91 in front; foreign numbers must start with their country code.
export const whatsapp = z
  .string()
  .transform((s) => s.replace(/\D/g, ""))
  .transform((d) => (d.length === 10 && /^[6-9]/.test(d) ? `91${d}` : d))
  .pipe(z.string().regex(/^[1-9]\d{9,14}$/, "Enter a WhatsApp number with its country code"));

// Times are 24-hour 'HH:MM' on the half hour, Varanasi time. Older pages send none: 08:00 (the default pick-up and return time).
export const tripTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[03]0$/, "Use a time like 10:00 or 18:30")
  .optional()
  .default("08:00");

const tripFields = {
  from: isoDate,
  to: isoDate,
  fromTime: tripTime,
  toTime: tripTime,
  area: z.string().min(1).max(40),
  delivery: z.enum(["delivery", "pickup"]),
  quantity: z.coerce.number().int().min(1).max(10).default(1),
};

function datesInOrder<T extends { from: string; to: string; fromTime?: string; toTime?: string }>(v: T, ctx: z.RefinementCtx) {
  if (v.to < v.from) ctx.addIssue({ code: "custom", path: ["to"], message: "The return date is before the pick-up date" });
  else if (v.to === v.from && v.fromTime && v.toTime && v.toTime <= v.fromTime) {
    ctx.addIssue({ code: "custom", path: ["toTime"], message: "The return time is before the pick-up time" });
  }
}

export const availabilityInput = z
  .object({ ...tripFields, type: z.enum(["scooter", "motorcycle"]).optional() })
  .superRefine(datesInOrder);

export const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

// A website request for one or more vehicles: each line is a model and how many of it. The ID
// documents travel as files next to this JSON (see POST /api/bookings).
const requestLine = z.object({
  model: z.string().min(1).max(40),
  quantity: z.coerce.number().int().min(1, "Choose at least 1").max(10, "At most 10 of one model"),
});

export const requestInput = z
  .object({
    from: tripFields.from,
    to: tripFields.to,
    fromTime: tripFields.fromTime,
    toTime: tripFields.toTime,
    area: tripFields.area,
    delivery: tripFields.delivery,
    lines: z.array(requestLine).min(1, "Choose at least one vehicle").max(10, "Choose at most 10 models"),
    name: z.string().trim().min(2, "Enter your name").max(80),
    // When logged in via phone, the verified phone is always used.
    // When logged in via email only, WhatsApp is required here.
    whatsapp: z.union([z.literal(""), whatsapp]).optional().default(""),
    // When logged in via email, the verified email is always used.
    email: z.union([z.literal(""), emailAddress]).optional().default(""),
    address: z.string().trim().max(300).optional().default(""),
    notes: z.string().trim().max(500).optional().default(""),
    website: z.string().optional().default(""), // honeypot: people never fill it in
  })
  .superRefine((v, ctx) => {
    datesInOrder(v, ctx);
    if (v.delivery === "delivery" && v.address.length < 5) {
      ctx.addIssue({ code: "custom", path: ["address"], message: "Add the full address for delivery" });
    }
    const models = v.lines.map((l) => l.model);
    if (new Set(models).size !== models.length) {
      ctx.addIssue({ code: "custom", path: ["lines"], message: "Each model can be chosen once; change its number instead" });
    }
    if (v.lines.reduce((n, l) => n + l.quantity, 0) > 10) {
      ctx.addIssue({ code: "custom", path: ["lines"], message: "For more than 10 vehicles, message us on WhatsApp" });
    }
  });
export type RequestInput = z.infer<typeof requestInput>;

export const documentReviewInput = z.object({
  status: z.enum(["verified", "rejected"]),
  reason: z.string().trim().max(200).optional(),
});

// Visitor login by one-time code: phone/WhatsApp or email (accepts legacy {phone} too).
const phoneCodeRequest = z
  .object({ channel: z.literal("phone").optional(), phone: whatsapp })
  .transform((v) => ({ channel: "phone" as const, target: v.phone }));
const emailCodeRequest = z
  .object({ channel: z.literal("email").optional(), email: emailAddress })
  .transform((v) => ({ channel: "email" as const, target: v.email }));

export const codeRequestInput = z.union([emailCodeRequest, phoneCodeRequest]);

const otpCode = z
  .string()
  .transform((s) => s.replace(/\s/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code"));

const phoneCodeVerify = z
  .object({ channel: z.literal("phone").optional(), phone: whatsapp, code: otpCode })
  .transform((v) => ({ channel: "phone" as const, target: v.phone, code: v.code }));
const emailCodeVerify = z
  .object({ channel: z.literal("email").optional(), email: emailAddress, code: otpCode })
  .transform((v) => ({ channel: "email" as const, target: v.email, code: v.code }));

export const codeVerifyInput = z.union([emailCodeVerify, phoneCodeVerify]);

export const loginInput = z.object({
  phone: phone10,
  pin: z.string().regex(/^\d{4,8}$/, "Enter your PIN"),
  portal: z.enum(["admin", "vendor"]).optional(),
});
export const changePinInput = z.object({
  currentPin: z.string().regex(/^\d{4,8}$/, "Enter your current PIN"),
  newPin: z.string().regex(/^\d{6}$/, "Your new PIN must be 6 digits"),
});

export const offerActionInput = z.object({ partnerId: z.coerce.number().int().positive().optional() });
export const reasonInput = z.object({ reason: z.string().trim().max(200).optional() });
export const handoverInput = z.object({
  paid: z.boolean().optional(),
  method: z.enum(["upi", "cash", "card", "bank_transfer"]).optional(),
  reference: z.string().trim().max(60).optional(),
});
export const acceptInput = z.object({ vehicleIds: z.array(z.coerce.number().int().positive()).max(10).optional() });

export const settingsInput = z
  .object({
    auto_offer: z.boolean(),
    rank_rule: z.enum(["margin", "reliable", "near"]),
    offer_window_minutes: z.union([z.literal(10), z.literal(15), z.literal(30)]),
    contact: z.object({
      whatsapp: z.string().regex(/^(\d{11,15})?$/, "WhatsApp: digits with the country code, or empty"),
      instagram: z.string().max(40),
      facebook: z.string().max(80),
      email: z.email().or(z.literal("")),
    }),
  })
  .partial();

export const partnerStatusInput = z.object({
  status: z.enum(["live", "paused"]),
  reason: z.string().trim().max(120).optional(),
});

export const vehicleStatusInput = z.object({ status: z.enum(["available", "unavailable"]) });

export const blockInput = z
  .object({
    kind: z.enum(["shop_rental", "repair", "personal"]),
    from: isoDate,
    to: isoDate,
    note: z.string().trim().max(200).optional(),
  })
  .superRefine(datesInOrder);

export const paidInput = z.object({ reference: z.string().trim().max(60).optional() });

export const visitorProfileInput = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80).optional(),
  whatsapp: z.union([z.literal(""), whatsapp]).optional(),
  email: z.union([z.literal(""), emailAddress]).optional(),
});

// ---------------------------------------------------------------- admin catalogue & pricing

export const catalogModelPatchInput = z
  .object({
    name: z.string().trim().min(2).max(80),
    spec: z.string().trim().min(2).max(80),
    model_year: z.coerce.number().int().min(1990).max(2100).nullable(),
    condition: z.enum(["good", "very_good", "like_new"]),
    price_per_day: z.coerce
      .number()
      .int("Whole rupees only")
      .min(99)
      .max(20000)
      .refine((v) => v % 100 === 99, "Price per day must end in 99 (e.g. 499, 599)"),
    deposit: z.coerce.number().int("Whole rupees only").min(0).max(50000),
    sort_order: z.coerce.number().int().min(0).max(999),
    is_active: z.boolean(),
  })
  .partial();

export const catalogAreaCreateInput = z.object({
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9_-]{1,39}$/, "Use lowercase letters, numbers, - or _ (e.g. nadesar)"),
  name: z.string().trim().min(2).max(60),
  delivery_fee: z.coerce.number().int("Whole rupees only").min(0).max(5000).default(0),
  sort_order: z.coerce.number().int().min(0).max(999).default(50),
  is_active: z.boolean().default(true),
});

export const catalogAreaPatchInput = z
  .object({
    name: z.string().trim().min(2).max(60),
    delivery_fee: z.coerce.number().int("Whole rupees only").min(0).max(5000),
    sort_order: z.coerce.number().int().min(0).max(999),
    is_active: z.boolean(),
  })
  .partial();

// ---------------------------------------------------------------- vendors (registered by the team)

// Optional text: blank becomes null.
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .nullish()
    .transform((s) => s || null);
const optDate = z
  .union([isoDate, z.literal("")])
  .nullish()
  .transform((d) => d || null);

export const vendorInput = z.object({
  business_name: z.string().trim().min(2, "Enter the business name").max(80),
  owner_name: z.string().trim().min(2, "Enter the owner's name").max(80),
  phone: phone10,
  whatsapp: z
    .union([z.literal(""), whatsapp])
    .nullish()
    .transform((s) => s || null),
  email: z
    .union([z.literal(""), z.email("Enter a valid email, or leave it empty")])
    .nullish()
    .transform((s) => s || null),
  address: optText(300),
  base_area_id: z.string().min(1, "Choose the base area").max(40),
  delivery_areas: z.array(z.string().min(1).max(40)).max(30).default([]),
  rental_licence_no: optText(40),
  rental_licence_expiry: optDate,
  upi_id: z
    .union([z.literal(""), z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z][\w.-]{1,}$/, "Enter a UPI ID like name@bank")])
    .nullish()
    .transform((s) => s || null),
  notes: optText(500),
});
export const newVendorInput = vendorInput.extend({ status: z.enum(["onboarding", "live"]).default("onboarding") });

export const vendorStatusInput = z.object({
  status: z.enum(["onboarding", "live", "paused", "left"]),
  reason: z.string().trim().max(120).optional(),
});

// 'up65ab 1234' -> 'UP65AB 1234': upper case, single spaces.
export const registrationNo = z
  .string()
  .transform((s) => s.toUpperCase().replace(/\s+/g, " ").trim())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9 -]{3,15}$/, "Enter the registration number like UP65 AB 1234"));

const optYear = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.coerce.number().int().min(1990, "Check the year").max(2100, "Check the year").nullable(),
);

export const vehicleInput = z.object({
  model_id: z.string().min(1, "Choose the model").max(40),
  registration_no: registrationNo,
  plate_type: z.enum(["commercial", "private"]).default("commercial"),
  year: optYear,
  colour: optText(30),
  condition: z.enum(["good", "very_good", "like_new"]),
  net_rate_per_day: z.coerce.number().int("Whole rupees only").min(0).max(20000),
  insurance_expiry: optDate,
  puc_expiry: optDate,
  permit_expiry: optDate,
  notes: optText(300),
  status: z.enum(["available", "unavailable", "retired"]).default("available"),
});
