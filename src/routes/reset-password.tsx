import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandMark, BrandName, Field } from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/lib/search";

export const Route = createFileRoute("/reset-password")({
  head: () => pageHead("Choose a new password", "Set a new password for your PharmaTrack account."),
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
      setError("Use at least 8 characters");
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    toast.success("Password updated");
    await navigate({ to: "/medicines", replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-card sm:p-8">
        <div className="flex items-center justify-center gap-2">
          <BrandMark />
          <BrandName />
        </div>
        <h1 className="mt-6 text-center text-xl font-bold tracking-tight">Choose a new password</h1>
        {ready === false ? (
          <div className="mt-6 space-y-4 text-center text-sm text-muted-foreground">
            <p>This reset link is no longer valid. Request a new one from the sign-in page.</p>
            <Button asChild variant="outline">
              <Link to="/auth">Back to sign in</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            <Field label="New password" htmlFor="new-password" error={error ?? undefined}>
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
              Save password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
