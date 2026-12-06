// Every read the screens make. All keys start with "pharma" so one invalidation refreshes
// stock, batches, movements, sales and purchases together after any change.
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error("No data returned.");
  return result.data;
}

export function refreshPharmacy(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: ["pharma"] });
}

export interface StockRow {
  id: string;
  code: string;
  name: string;
  generic_name: string;
  barcode: string | null;
  category: string;
  manufacturer: string;
  description: string;
  selling_price: number;
  purchase_price: number;
  min_stock: number;
  unit: string;
  total_quantity: number;
  sellable_quantity: number;
  nearest_expiry: string | null;
}

export const stockQuery = queryOptions({
  queryKey: ["pharma", "stock"],
  queryFn: async (): Promise<StockRow[]> => {
    const rows = unwrap(await supabase.from("medicine_stock").select("*").order("name"));
    return rows.map((r) => ({
      id: r.id ?? "",
      code: r.code ?? "",
      name: r.name ?? "",
      generic_name: r.generic_name ?? "",
      barcode: r.barcode,
      category: r.category ?? "General",
      manufacturer: r.manufacturer ?? "",
      description: r.description ?? "",
      selling_price: Number(r.selling_price ?? 0),
      purchase_price: Number(r.purchase_price ?? 0),
      min_stock: r.min_stock ?? 0,
      unit: r.unit ?? "",
      total_quantity: r.total_quantity ?? 0,
      sellable_quantity: r.sellable_quantity ?? 0,
      nearest_expiry: r.nearest_expiry,
    }));
  },
});

export type BatchRow = Tables<"medicine_batches"> & {
  medicines: { name: string; code: string; unit: string } | null;
};

export const batchesQuery = queryOptions({
  queryKey: ["pharma", "batches"],
  queryFn: async (): Promise<BatchRow[]> =>
    unwrap(
      await supabase
        .from("medicine_batches")
        .select("*, medicines(name, code, unit)")
        .order("expiry_date"),
    ),
});

export type MovementRow = Tables<"stock_movements"> & { medicines: { name: string } | null };

export const movementsQuery = queryOptions({
  queryKey: ["pharma", "movements"],
  queryFn: async (): Promise<MovementRow[]> =>
    unwrap(
      await supabase
        .from("stock_movements")
        .select("*, medicines(name)")
        .order("created_at", { ascending: false })
        .limit(500),
    ),
});

export type SupplierRow = Tables<"suppliers">;

export const suppliersQuery = queryOptions({
  queryKey: ["pharma", "suppliers"],
  queryFn: async (): Promise<SupplierRow[]> =>
    unwrap(await supabase.from("suppliers").select("*").order("name")),
});

export type PurchaseItemRow = Tables<"purchase_items"> & {
  medicines: { name: string; unit: string } | null;
};
export type PurchaseRow = Tables<"purchases"> & {
  suppliers: { name: string } | null;
  purchase_items: PurchaseItemRow[];
};

export const purchasesQuery = queryOptions({
  queryKey: ["pharma", "purchases"],
  queryFn: async (): Promise<PurchaseRow[]> =>
    unwrap(
      await supabase
        .from("purchases")
        .select("*, suppliers(name), purchase_items(*, medicines(name, unit))")
        .order("created_at", { ascending: false })
        .limit(300),
    ),
});

export type SaleRow = Tables<"sales"> & { sale_items: Tables<"sale_items">[] };

export const salesQuery = queryOptions({
  queryKey: ["pharma", "sales"],
  queryFn: async (): Promise<SaleRow[]> =>
    unwrap(
      await supabase
        .from("sales")
        .select("*, sale_items(*)")
        .order("created_at", { ascending: false })
        .limit(300),
    ),
});

/** Sales completed since `dayStart` (the start of today on this device). */
export const todaySalesQuery = (dayStart: string) =>
  queryOptions({
    queryKey: ["pharma", "sales", "today", dayStart],
    queryFn: async (): Promise<{ count: number; total: number }> => {
      const rows = unwrap(
        await supabase.from("sales").select("total").gte("created_at", dayStart).limit(5000),
      );
      return { count: rows.length, total: rows.reduce((sum, r) => sum + Number(r.total), 0) };
    },
  });

export async function fetchSale(id: string): Promise<SaleRow> {
  return unwrap(await supabase.from("sales").select("*, sale_items(*)").eq("id", id).single());
}

/** One sale with its items; null when no sale has this id. */
export const saleQuery = (id: string) =>
  queryOptions({
    queryKey: ["pharma", "sales", "detail", id],
    queryFn: async (): Promise<SaleRow | null> => {
      const result = await supabase.from("sales").select("*, sale_items(*)").eq("id", id).maybeSingle();
      if (result.error) throw new Error(result.error.message);
      return result.data;
    },
  });

export type Role = "manager" | "pharmacist";

export interface Me {
  id: string;
  email: string;
  name: string;
  role: Role | null;
}

function pickRole(roles: readonly { role: Role }[]): Role | null {
  if (roles.some((r) => r.role === "manager")) return "manager";
  if (roles.some((r) => r.role === "pharmacist")) return "pharmacist";
  return null;
}

export const meQuery = (userId: string, email: string) =>
  queryOptions({
    queryKey: ["pharma", "me", userId],
    queryFn: async (): Promise<Me> => {
      const [profile, roles] = await Promise.all([
        supabase.from("profiles").select("full_name, email, is_active").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
      ]);
      if (profile.error) throw new Error(profile.error.message);
      const fullName = profile.data?.full_name ?? "";
      return {
        id: userId,
        email,
        name: fullName || email.split("@")[0] || "موظف",
        // A deactivated account keeps its role on record but has no access.
        role: profile.data?.is_active === false ? null : pickRole(unwrap(roles)),
      };
    },
  });

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: Role | null;
  active: boolean;
  created_at: string;
}

export const staffQuery = queryOptions({
  queryKey: ["pharma", "staff"],
  queryFn: async (): Promise<StaffMember[]> => {
    const [profiles, roles] = await Promise.all([
      supabase.from("profiles").select("id, full_name, email, is_active, created_at").order("created_at"),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    const roleRows = unwrap(roles);
    return unwrap(profiles).map((p) => ({
      id: p.id,
      name: p.full_name || p.email,
      email: p.email,
      active: p.is_active,
      created_at: p.created_at,
      role: pickRole(roleRows.filter((r) => r.user_id === p.id)),
    }));
  },
});
