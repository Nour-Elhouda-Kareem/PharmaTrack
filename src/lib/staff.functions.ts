// Staff management actions. Each one checks on the server that the caller is an active manager.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  staffActiveSchema,
  staffCreateSchema,
  staffPasswordSchema,
  staffUpdateSchema,
} from "@/lib/pharmacy";
import {
  assertManager,
  createStaffAccount,
  resetStaffPassword,
  setStaffActive,
  updateStaffAccount,
} from "./staff.server";

export const createStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => staffCreateSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context.userId);
    return createStaffAccount(data);
  });

export const updateStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => staffUpdateSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context.userId);
    return updateStaffAccount(context.userId, data);
  });

export const setStaffStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => staffActiveSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context.userId);
    return setStaffActive(context.userId, data);
  });

export const resetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => staffPasswordSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context.userId);
    return resetStaffPassword(data);
  });
