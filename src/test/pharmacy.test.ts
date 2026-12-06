import { describe, expect, it } from "vitest";
import {
  allocateFefo,
  cartTotals,
  expiryAlerts,
  needsRestock,
  purchaseItemSchema,
  expiryStatus,
  medicineSchema,
  medicinesSold,
  stockLevel,
  totalUnits,
} from "@/lib/pharmacy";

const today = "2026-12-01";
const batch = (id: string, quantity: number, expiry_date: string) => ({
  id,
  batch_number: id,
  quantity,
  expiry_date,
});

describe("expiry status", () => {
  it("is expired once the expiry date has passed", () => {
    expect(expiryStatus("2026-11-30", today)).toBe("expired");
  });
  it("is expiring soon within 90 days", () => {
    expect(expiryStatus("2026-12-01", today)).toBe("expiring");
    expect(expiryStatus("2027-03-01", today)).toBe("expiring"); // exactly 90 days
  });
  it("is valid beyond 90 days", () => {
    expect(expiryStatus("2027-03-02", today)).toBe("valid");
  });
});

describe("first expired, first out", () => {
  const batches = [
    batch("late", 10, "2028-01-01"),
    batch("expired", 50, "2026-11-01"),
    batch("early", 4, "2027-01-15"),
  ];
  it("sells the earliest-expiring batch first and spills into the next", () => {
    const { allocations, shortfall } = allocateFefo(batches, 6, today);
    expect(allocations.map((a) => [a.batch.id, a.quantity])).toEqual([
      ["early", 4],
      ["late", 2],
    ]);
    expect(shortfall).toBe(0);
  });
  it("never sells an expired batch or more than is in stock", () => {
    const { allocations, shortfall } = allocateFefo(batches, 20, today);
    expect(allocations.some((a) => a.batch.id === "expired")).toBe(false);
    expect(allocations.reduce((sum, a) => sum + a.quantity, 0)).toBe(14);
    expect(shortfall).toBe(6);
  });
});

describe("cart totals", () => {
  const lines = [
    { unitPrice: 3.5, quantity: 2 },
    { unitPrice: 8.9, quantity: 1 },
  ];
  it("adds up the subtotal and takes off the discount", () => {
    expect(cartTotals(lines, 1.9)).toEqual({ subtotal: 15.9, discount: 1.9, total: 14 });
  });
  it("never lets the discount exceed the subtotal or go negative", () => {
    expect(cartTotals(lines, 100).total).toBe(0);
    expect(cartTotals(lines, -5).total).toBe(15.9);
  });
});

describe("low stock", () => {
  it("uses each medicine's own minimum stock level", () => {
    expect(stockLevel(0, 10)).toBe("out");
    expect(stockLevel(10, 10)).toBe("low");
    expect(stockLevel(11, 10)).toBe("ok");
  });
});

describe("medicine validation", () => {
  const valid = {
    name: "Panadol",
    generic_name: "",
    barcode: "",
    category: "General",
    manufacturer: "",
    description: "",
    selling_price: "3.5",
    purchase_price: "0",
    min_stock: "5",
    unit: "Box",
  };
  it("accepts a complete medicine", () => {
    expect(medicineSchema.safeParse(valid).success).toBe(true);
  });
  it("requires a name", () => {
    expect(medicineSchema.safeParse({ ...valid, name: "  " }).success).toBe(false);
  });
  it("requires a selling price above zero", () => {
    expect(medicineSchema.safeParse({ ...valid, selling_price: "0" }).success).toBe(false);
  });
  it("rejects a negative purchase price", () => {
    expect(medicineSchema.safeParse({ ...valid, purchase_price: "-1" }).success).toBe(false);
  });
});

describe("dashboard alerts", () => {
  it("lists medicines at or under their minimum, and those with nothing to sell", () => {
    const rows = needsRestock([
      { name: "ok", sellable_quantity: 11, min_stock: 10 },
      { name: "low", sellable_quantity: 10, min_stock: 10 },
      { name: "out", sellable_quantity: 0, min_stock: 0 },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["out", "low"]);
  });
  it("counts batches expiring within 90 days separately from expired ones", () => {
    const { expired, expiring } = expiryAlerts(
      [
        batch("gone", 5, "2026-11-30"),
        batch("soon", 5, "2027-03-01"),
        batch("fine", 5, "2027-03-02"),
        batch("empty", 0, "2026-12-10"),
      ],
      today,
    );
    expect(expired.map((b) => b.id)).toEqual(["gone"]);
    expect(expiring.map((b) => b.id)).toEqual(["soon"]);
  });
});

describe("purchase lines", () => {
  const line = {
    medicine_id: "m1",
    quantity: "10",
    purchase_price: "2.5",
    batch_number: "B1",
    expiry_date: "2027-06-01",
  };
  it("accepts a complete line", () => {
    expect(purchaseItemSchema(today).safeParse(line).success).toBe(true);
  });
  it("rejects a zero quantity and an expiry date that has passed", () => {
    expect(purchaseItemSchema(today).safeParse({ ...line, quantity: "0" }).success).toBe(false);
    expect(purchaseItemSchema(today).safeParse({ ...line, expiry_date: "2026-11-30" }).success).toBe(false);
  });
});

describe("medicines sold in a sale", () => {
  const items = (...names: string[]) => names.map((medicine_name) => ({ medicine_name }));
  it("shows up to two names and counts the rest", () => {
    expect(medicinesSold(items("Panadol", "Brufen"))).toEqual({ shown: ["Panadol", "Brufen"], more: 0 });
    expect(medicinesSold(items("Panadol", "Brufen", "Zyrtec", "Losec"))).toEqual({
      shown: ["Panadol", "Brufen"],
      more: 2,
    });
  });
  it("lists a medicine once when it was taken from two batches", () => {
    expect(medicinesSold(items("Panadol", "Panadol", "Brufen"))).toEqual({
      shown: ["Panadol", "Brufen"],
      more: 0,
    });
  });
  it("adds up the quantity of every line", () => {
    expect(totalUnits([{ quantity: 2 }, { quantity: 3 }])).toBe(5);
  });
});

describe("staff self-protection", () => {
  it("stops a manager from deactivating or demoting their own account", async () => {
    const { selfChangeBlocked } = await import("@/lib/pharmacy");
    expect(selfChangeBlocked("a", "a", { active: false })).toBe("You cannot deactivate your own account.");
    expect(selfChangeBlocked("a", "a", { role: "pharmacist" })).toBe("You cannot change your own role.");
    expect(selfChangeBlocked("a", "a", { role: "manager" })).toBeNull();
  });
  it("lets a manager change another account", async () => {
    const { selfChangeBlocked } = await import("@/lib/pharmacy");
    expect(selfChangeBlocked("a", "b", { active: false })).toBeNull();
    expect(selfChangeBlocked("a", "b", { role: "pharmacist" })).toBeNull();
  });
});
