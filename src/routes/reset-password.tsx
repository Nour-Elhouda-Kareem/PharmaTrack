import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandMark, BrandName, Field } from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/arabic";
import { pageHead } from "@/lib/search";

export const Route = createFileRoute("/reset-password")({
  head: () => pageHead("اختيار كلمة مرور جديدة", "عيّن كلمة مرور جديدة لحسابك في PharmaTrack."),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The emailed link opens this page with type=recovery and signs the person in just long
  // enough to choose a new password.
  useEffect(() => {
    const fromLink = window.location.hash.includes("type=recovery");
    void supabase.auth.getSession().then(({ data }) => setReady(fromLink || data.session !== null));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("استخدم 8 أحرف على الأقل");
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(translateError(updateError.message));
      return;
    }
    toast.success("تم تحديث كلمة المرور");
    await navigate({ to: "/medicines", replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-card sm:p-8">
        <div className="flex items-center justify-center gap-2">
          <BrandMark />
          <BrandName />
        </div>
        <h1 className="mt-6 text-center text-xl font-bold tracking-tight">اختيار كلمة مرور جديدة</h1>
        {ready === false ? (
          <div className="mt-6 space-y-4 text-center text-sm text-muted-foreground">
            <p>هذا الرابط لم يعد صالحًا. اطلب رابطًا جديدًا من صفحة تسجيل الدخول.</p>
            <Button asChild variant="outline">
              <Link to="/auth">العودة إلى تسجيل الدخول</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            <Field label="كلمة المرور الجديدة" htmlFor="new-password" error={error ?? undefined}>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Button type="submit" className="w-full" disabled={busy || ready === null}>
              {busy ? <Loader2 className="animate-spin" /> : null}
              حفظ كلمة المرور
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
