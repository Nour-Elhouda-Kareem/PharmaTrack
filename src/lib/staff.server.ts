// Staff account changes. These run on the server with full rights, so every caller must be
// checked with assertManager first.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { selfChangeBlocked, type StaffRole } from "@/lib/pharmacy";

// Sign-in is blocked for this long when an account is deactivated (about 100 years).
const BLOCKED_FOR = "876000h";

function fail(message: string | undefined): never {
  if (message && /already (been )?registered|already exists|duplicate/i.test(message)) {
    throw new Error("This email is already registered.");
  }
  throw new Error(message || "Could not save the staff account.");
}

export async function assertManager(userId: string) {
  const { data, error } = await supabaseAdmin.rpc("has_role", { _user_id: userId, _role: "manager" });
  if (error || data !== true) throw new Error("Only managers can manage staff.");
}

async function setRole(userId: string, role: StaffRole) {
  const existing = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (existing.error) fail(existing.error.message);
  const roles = existing.data ?? [];
  if (roles.length === 1 && roles[0]?.role === role) return;
  const removed = await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
  if (removed.error) fail(removed.error.message);
  const added = await supabaseAdmin.from("user_roles").insert({ user_id: userId, role });
  if (added.error) fail(added.error.message);
}

export async function createStaffAccount(input: {
  full_name: string;
  email: string;
  password: string;
  role: StaffRole;
}) {
  const created = await supabaseAdmin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.full_name },
  });
  if (created.error || !created.data.user) fail(created.error?.message);
  const id = created.data.user.id;
  try {
    const profile = await supabaseAdmin
      .from("profiles")
      .upsert({ id, full_name: input.full_name, email: input.email, is_active: true });
    if (profile.error) fail(profile.error.message);
    await setRole(id, input.role);
  } catch (error) {
    // Never leave a half-made account behind.
    await supabaseAdmin.auth.admin.deleteUser(id);
    throw error;
  }
  return { id };
}

export async function updateStaffAccount(
  callerId: string,
  input: { id: string; full_name: string; email: string; role: StaffRole },
) {
  const blocked = selfChangeBlocked(callerId, input.id, { role: input.role });
  if (blocked) throw new Error(blocked);
  const current = await supabaseAdmin.from("profiles").select("email").eq("id", input.id).maybeSingle();
  if (current.error) fail(current.error.message);
  if (!current.data) throw new Error("Staff member not found.");
  const emailChanged = current.data.email.toLowerCase() !== input.email;
  const account = await supabaseAdmin.auth.admin.updateUserById(input.id, {
    ...(emailChanged ? { email: input.email, email_confirm: true } : {}),
    user_metadata: { full_name: input.full_name },
  });
  if (account.error) fail(account.error.message);
  const profile = await supabaseAdmin
    .from("profiles")
    .update({ full_name: input.full_name, email: input.email })
    .eq("id", input.id);
  if (profile.error) fail(profile.error.message);
  await setRole(input.id, input.role);
  return { id: input.id };
}

export async function setStaffActive(callerId: string, input: { id: string; active: boolean }) {
  const blocked = selfChangeBlocked(callerId, input.id, { active: input.active });
  if (blocked) throw new Error(blocked);
  // Permissions go first, so data access stops even if the sign-in block fails.
  const profile = await supabaseAdmin
    .from("profiles")
    .update({ is_active: input.active })
    .eq("id", input.id)
    .select("id");
  if (profile.error) fail(profile.error.message);
  if (!profile.data || profile.data.length === 0) throw new Error("Staff member not found.");
  const account = await supabaseAdmin.auth.admin.updateUserById(input.id, {
    ban_duration: input.active ? "none" : BLOCKED_FOR,
  });
  if (account.error) fail(account.error.message);
  return { id: input.id };
}

export async function resetStaffPassword(input: { id: string; password: string }) {
  const account = await supabaseAdmin.auth.admin.updateUserById(input.id, {
    password: input.password,
  });
  if (account.error) fail(account.error.message);
  return { id: input.id };
}
