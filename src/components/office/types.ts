// Shapes of what the back-office API returns (see src/lib/dashboard.ts, bookings.ts, partner.ts).

export type BookingStatus =
  | "requested"
  | "offered"
  | "accepted"
  | "confirmed"
  | "handed_over"
  | "returned"
  | "settled"
  | "waitlisted"
  | "cancelled";

export type Booking = {
  id: number;
  code: string;
  status: BookingStatus;
  created_at: string;
  pickup_date: string;
  return_date: string;
  pickup_time: string;
  return_time: string;
  days: number;
  quantity: number;
  delivery: "delivery" | "pickup";
  area_id: string;
  area_name: string;
  address: string | null;
  notes: string | null;
  model_id: string;
  model_name: string;
  vehicle_type: "scooter" | "motorcycle";
  price_per_day: number;
  rental_amount: number;
  delivery_fee: number;
  total_amount: number;
  deposit_amount: number;
  customer_name: string | null;
  customer_whatsapp: string | null;
  customer_email: string | null;
  partner_id: number | null;
  partner_code: string | null;
  partner_name: string | null;
  pending_offer_id: number | null;
  offered_partner_id: number | null;
  offered_partner_name: string | null;
  offer_expires_at: string | null;
  vehicles: string[];
  overdue: boolean;
  request_id: number | null;
  documents_required: boolean;
  documents_verified: number;
  documents_rejected: number;
};

export type DocumentKind = "aadhaar" | "driving_licence";
export type DocumentStatus = "pending" | "verified" | "rejected";
export type RequestDocument = {
  kind: DocumentKind;
  file_name: string;
  mime_type?: string;
  size_bytes?: number;
  status: DocumentStatus;
  reject_reason: string | null;
  reviewed_at?: string | null;
  reviewed_by_name?: string | null;
  uploaded_at: string;
  purged_at?: string | null;
};

export type Todo = {
  kind: "offer" | "confirm" | "payout" | "overdue" | "papers" | "stock" | "waitlist";
  text: string;
  bookingId?: number;
  partnerId?: number;
  settlementId?: number;
  suggestion?: { partnerId: number; name: string } | null;
  amount?: number;
};

export type PartnerScore = {
  partner_id: number;
  code: string;
  business_name: string;
  owner_name: string;
  phone: string;
  status: "onboarding" | "live" | "paused" | "left";
  pause_reason: string | null;
  base_area_id: string;
  delivery_areas: string[];
  scooters: number;
  motorcycles: number;
  scooters_free_today: number;
  motorcycles_free_today: number;
  avg_margin_pct: number | null;
  offers_answered: number;
  offers_accepted: number;
  payout_due: number;
  next_paper_expiry: string | null;
};

export type Settings = {
  auto_offer: boolean;
  rank_rule: "margin" | "reliable" | "near";
  offer_window_minutes: number;
  contact: { whatsapp: string; instagram: string; facebook: string; email: string };
};

export type Overview = {
  today: string;
  settings: Settings;
  stages: { key: string; label: string; count: number; needsYou: boolean }[];
  todos: Todo[];
  bookings: Booking[];
  partners: PartnerScore[];
  week: { day: string; scooters: number; motorcycles: number }[];
  searches: { today: number; week: number; empty_week: number };
};

export type Candidate = {
  partner_id: number;
  code: string;
  business_name: string;
  partner_status: string;
  free_count: number;
  delivers: boolean;
  best_margin_per_day: number | null;
  acceptance_rate: number | null;
  same_area: boolean;
  ok: boolean;
  why: string;
};

export type BookingDetail = {
  booking: Booking;
  candidates: Candidate[];
  history: { at: string; actor: string; action: string; detail: Record<string, unknown>; user_name: string | null }[];
  payments: { kind: string; amount: number; method: string; reference: string | null; received_at: string }[];
  settlement: { id: number; partner_share: number; commission: number; status: "due" | "paid"; paid_on: string | null; reference: string | null } | null;
  documents: RequestDocument[];
  siblings: { id: number; code: string; status: BookingStatus; quantity: number; model_name: string }[];
  confirmationUrl: string | null;
};

export const STATUS_LABEL: Record<BookingStatus, string> = {
  requested: "Needs a partner",
  waitlisted: "Waitlisted",
  offered: "Offered",
  accepted: "Ready to confirm",
  confirmed: "Confirmed",
  handed_over: "On ride",
  returned: "Payout due",
  settled: "Settled",
  cancelled: "Cancelled",
};

// ---------------------------------------------------------------- vendors (src/lib/vendors.ts)

export type VendorStatus = "onboarding" | "live" | "paused" | "left";

export type VendorRow = {
  id: number;
  code: string;
  business_name: string;
  owner_name: string;
  phone: string;
  status: VendorStatus;
  pause_reason: string | null;
  base_area_id: string;
  base_area_name: string;
  rental_licence_expiry: string | null;
  documents_checked_on: string | null;
  joined_on: string;
  vehicles_live: number;
  vehicles_total: number;
  last_login_at: string | null;
  must_change_pin: boolean;
  has_login: boolean;
};

export type VendorFull = {
  id: number;
  code: string;
  business_name: string;
  owner_name: string;
  phone: string;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  base_area_id: string;
  status: VendorStatus;
  pause_reason: string | null;
  rental_licence_no: string | null;
  rental_licence_expiry: string | null;
  upi_id: string | null;
  joined_on: string;
  notes: string | null;
  documents_checked_on: string | null;
  delivery_areas: string[];
  user_id: number | null;
  last_login_at: string | null;
  must_change_pin: boolean;
  login_active: boolean;
};

export type AdminVehicle = {
  id: number;
  model_id: string;
  model_name: string;
  type: "scooter" | "motorcycle";
  price_per_day: number;
  registration_no: string;
  plate_type: "commercial" | "private";
  year: number | null;
  colour: string | null;
  condition: "good" | "very_good" | "like_new";
  net_rate_per_day: number;
  status: "available" | "unavailable" | "retired";
  status_now: string | null;
  booking_code: string | null;
  insurance_expiry: string | null;
  puc_expiry: string | null;
  permit_expiry: string | null;
  notes: string | null;
};

export type VendorOptions = {
  areas: { id: string; name: string }[];
  models: { id: string; name: string; type: string; price_per_day: number; condition: string }[];
};

export const VENDOR_STATUS_LABEL: Record<VendorStatus, string> = {
  onboarding: "Onboarding",
  live: "Live",
  paused: "Paused",
  left: "Left",
};
