// Pharmacy rules shared by the screens. The database enforces the same rules when a sale,
// purchase or adjustment is saved; these keep the screens honest before saving.
import { z } from "zod";
import { translateError } from "@/lib/arabic";

export const EXPIRING_SOON_DAYS = 90;

export const CATEGORIES = [
  "Pain Relief",
  "Antibiotics",
  "Allergy",
  "Digestive",
  "Diabetes",
  "Cardiovascular",
  "Vitamins",
  "Respiratory",
  "Skin Care",
  "General",
] as const;

export const UNITS = ["Box", "Bottle", "Strip", "Tube", "Piece", "Pack", "Vial"] as const;

export type ExpiryStatus = "expired" | "expiring" | "valid";
export type StockLevel = "out" | "low" | "ok";

/** Today's date as YYYY-MM-DD in the device's own timezone. */
export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Whole days from `today` until `expiry` (negative once the date has passed). */
export function daysUntil(expiry: string, today: string): number {
  const ms = Date.parse(`${expiry}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

export function expiryStatus(expiry: string, today: string): ExpiryStatus {
  const days = daysUntil(expiry, today);
  if (days < 0) return "expired";
  if (days <= EXPIRING_SOON_DAYS) return "expiring";
  return "valid";
}

/** Low stock is judged on what can actually be sold, against the medicine's own minimum. */
export function stockLevel(sellableQuantity: number, minStock: number): StockLevel {
  if (sellableQuantity <= 0) return "out";
  if (sellableQuantity <= minStock) return "low";
  return "ok";
}

/** Midnight today on this device, as a timestamp the database can compare sales against. */
export function startOfTodayISO(now: Date = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
}

/** Medicines that need restocking: nothing sellable, or at or under their minimum. */
export function needsRestock<M extends { sellable_quantity: number; min_stock: number }>(
  medicines: readonly M[],
): M[] {
  return medicines
    .filter((m) => stockLevel(m.sellable_quantity, m.min_stock) !== "ok")
    .sort((a, b) => a.sellable_quantity - b.sellable_quantity);
}

/** Batches still in stock that are expired or expire within the warning window, soonest first. */
export function expiryAlerts<B extends { quantity: number; expiry_date: string }>(
  batches: readonly B[],
  today: string,
): { expired: B[]; expiring: B[] } {
  const live = batches
    .filter((b) => b.quantity > 0)
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  return {
    expired: live.filter((b) => expiryStatus(b.expiry_date, today) === "expired"),
    expiring: live.filter((b) => expiryStatus(b.expiry_date, today) === "expiring"),
  };
}

export interface BatchLike {
  id: string;
  batch_number: string;
  quantity: number;
  expiry_date: string;
}

export interface Allocation<B extends BatchLike> {
  batch: B;
  quantity: number;
}

/**
 * First Expired, First Out: take from the batch that expires soonest, never from an expired
 * batch, and never more than a batch holds. `shortfall` is what could not be covered.
 */
export function allocateFefo<B extends BatchLike>(
  batches: readonly B[],
  quantity: number,
  today: string,
): { allocations: Allocation<B>[]; shortfall: number } {
  const usable = batches
    .filter((b) => b.quantity > 0 && expiryStatus(b.expiry_date, today) !== "expired")
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  const allocations: Allocation<B>[] = [];
  let remaining = Math.max(0, Math.floor(quantity));
  for (const batch of usable) {
    if (remaining === 0) break;
    const take = Math.min(remaining, batch.quantity);
    allocations.push({ batch, quantity: take });
    remaining -= take;
  }
  return { allocations, shortfall: remaining };
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** Subtotal, discount and total for a cart. The discount can never exceed the subtotal. */
export function cartTotals(
  lines: readonly { unitPrice: number; quantity: number }[],
  discount: number,
): { subtotal: number; discount: number; total: number } {
  const subtotal = cents(lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0));
  const safe = Number.isFinite(discount) ? discount : 0;
  const applied = cents(Math.min(Math.max(safe, 0), subtotal));
  return { subtotal, discount: applied, total: cents(subtotal - applied) };
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
/** Medicine names for a sale row: each name once, the first `limit` shown, the rest counted. */
export function medicinesSold(
  items: readonly { medicine_name: string }[],
  limit = 2,
): { shown: string[]; more: number } {
  const names = [...new Set(items.map((i) => i.medicine_name))];
  return { shown: names.slice(0, limit), more: Math.max(0, names.length - limit) };
}

/** Total units in a sale across all its lines. */
export function totalUnits(items: readonly { quantity: number }[]): number {
  return items.reduce((sum, i) => sum + i.quantity, 0);
}

export function formatMoney(value: number): string {
  return money.format(value);
}

const numberField = (message: string) => z.coerce.number({ error: message });

export const medicineSchema = z.object({
  name: z.string().trim().min(1, "اسم الدواء مطلوب").max(120, "الاسم طويل جدًا"),
  generic_name: z.string().trim().max(120, "الاسم العلمي طويل جدًا"),
  barcode: z.string().trim().max(64, "الباركود طويل جدًا"),
  category: z.string().trim().min(1, "اختر التصنيف"),
  manufacturer: z.string().trim().max(120, "اسم الشركة المصنعة طويل جدًا"),
  description: z.string().trim().max(500, "الوصف طويل جدًا"),
  selling_price: numberField("أدخل سعر البيع").gt(
    0,
    "يجب أن يكون سعر البيع أكبر من صفر",
  ),
  purchase_price: numberField("أدخل سعر الشراء").min(0, "لا يمكن أن يكون سعر الشراء سالبًا"),
  min_stock: numberField("أدخل الحد الأدنى للمخزون")
    .int("استخدم رقمًا صحيحًا")
    .min(0, "لا يمكن أن يكون الحد الأدنى سالبًا"),
  unit: z.string().trim().min(1, "اختر الوحدة"),
});

/** One line of a purchase order. Stock that has already expired cannot be ordered. */
export const purchaseItemSchema = (today: string) =>
  z.object({
    medicine_id: z.string().min(1, "اختر الدواء"),
    quantity: numberField("أدخل الكمية").int("استخدم رقمًا صحيحًا").gt(0, "الكمية يجب أن تكون أكبر من صفر"),
    purchase_price: numberField("أدخل سعر الشراء").min(0, "لا يمكن أن يكون سعر الشراء سالبًا"),
    batch_number: z.string().trim().min(1, "رقم التشغيلة مطلوب").max(60, "رقم التشغيلة طويل جدًا"),
    expiry_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "أدخل تاريخ الانتهاء")
      .refine((date) => date >= today, "تاريخ الانتهاء قد مضى"),
  });

export type StaffRole = "manager" | "pharmacist";

const staffName = z.string().trim().min(1, "الاسم الكامل مطلوب").max(100, "الاسم طويل جدًا");
const staffEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email("أدخل بريدًا إلكترونيًا صحيحًا")
  .max(255, "البريد الإلكتروني طويل جدًا");
const staffPassword = z
  .string()
  .min(8, "استخدم 8 أحرف على الأقل")
  .max(72, "كلمة المرور طويلة جدًا");
const staffRole = z.enum(["manager", "pharmacist"], { error: "اختر الصلاحية" });
const staffId = z.string().uuid();

export const staffCreateSchema = z.object({
  full_name: staffName,
  email: staffEmail,
  password: staffPassword,
  role: staffRole,
});
export const staffUpdateSchema = z.object({
  id: staffId,
  full_name: staffName,
  email: staffEmail,
  role: staffRole,
});
export const staffPasswordSchema = z.object({ id: staffId, password: staffPassword });
export const staffActiveSchema = z.object({ id: staffId, active: z.boolean() });

/**
 * A manager can never demote or deactivate their own account, so the pharmacy always keeps at
 * least one active manager. Returns the reason the change is refused, or null when it is allowed.
 */
export function selfChangeBlocked(
  callerId: string,
  targetId: string,
  change: { role?: StaffRole | null; active?: boolean },
): string | null {
  if (callerId !== targetId) return null;
  if (change.active === false) return "You cannot deactivate your own account.";
  if (change.role !== undefined && change.role !== "manager") {
    return "You cannot change your own role.";
  }
  return null;
}

/** First validation message per field, for showing under each input. */
export function fieldErrors(issues: readonly { path: PropertyKey[]; message: string }[]) {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in errors)) errors[key] = issue.message;
  }
  return errors;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return translateError(error.message);
  if (typeof error === "object" && error !== null && "message" in error) {
    return translateError(String((error as { message: unknown }).message));
  }
  return "حدث خطأ. حاول مجددًا.";
}
