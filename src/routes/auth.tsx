import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2, MailCheck } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/arabic";
import { fieldErrors } from "@/lib/pharmacy";
import { pageHead } from "@/lib/search";
import logo from "@/assets/pharmatrack-logo.jpg.asset.json";

export const Route = createFileRoute("/auth")({
  head: () => pageHead("تسجيل الدخول", "سجّل الدخول إلى PharmaTrack لإدارة صيدليتك."),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

const email = z.string().trim().email("أدخل بريدًا إلكترونيًا صحيحًا").max(255);
const schemas = {
  signin: z.object({ email, password: z.string().min(1, "أدخل كلمة المرور") }),
  signup: z.object({
    name: z.string().trim().min(1, "أدخل اسمك").max(100, "الاسم طويل جدًا"),
    email,
    password: z.string().min(8, "استخدم 8 أحرف على الأقل").max(72, "كلمة المرور طويلة جدًا"),
  }),
  forgot: z.object({ email }),
};

const copy: Record<Mode, { title: string; subtitle: string; action: string }> = {
  signin: {
    title: "مرحبًا بعودتك",
    subtitle: "سجّل الدخول لإدارة صيدليتك.",
    action: "تسجيل الدخول",
  },
  signup: {
    title: "إنشاء حساب",
    subtitle: "أول حساب يصبح مدير الصيدلية.",
    action: "إنشاء الحساب",
  },
  forgot: {
    title: "إعادة تعيين كلمة المرور",
    subtitle: "سنرسل إليك رابطًا عبر البريد لاختيار كلمة مرور جديدة.",
    action: "إرسال رابط إعادة التعيين",
  },
};

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/medicines", replace: true });
    });
  }, [navigate]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    setSent(null);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = schemas[mode].safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        });
        if (error) {
          setErrors({
            form: /confirm/i.test(error.message)
              ? "يرجى تأكيد بريدك الإلكتروني أولًا — ستجد الرابط في صندوق الوارد."
              : "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
          });
          return;
        }
        await navigate({ to: "/medicines", replace: true });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: form.name.trim() },
          },
        });
        if (error) {
          setErrors({ form: translateError(error.message) });
          return;
        }
        if (data.session) await navigate({ to: "/medicines", replace: true });
        else setSent("تحقق من بريدك الإلكتروني وافتح رابط التأكيد لإكمال التسجيل.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(form.email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) {
          setErrors({ form: translateError(error.message) });
          return;
        }
        setSent("إذا كان لهذا البريد حساب، فسيصلك رابط إعادة التعيين قريبًا.");
      }
    } finally {
      setBusy(false);
    }
  }

  const text = copy[mode];

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md">
        <div className="rounded-2xl border bg-card p-6 shadow-card sm:p-8">
          <img
            src={logo.url}
            alt="PharmaTrack"
            width={1083}
            height={590}
            fetchPriority="high"
            className="mx-auto h-auto w-56"
          />
          <h1 className="mt-6 text-center text-xl font-bold tracking-tight">{text.title}</h1>
          <p className="mt-1 text-center text-sm text-muted-foreground">{text.subtitle}</p>

          {sent ? (
            <div className="mt-6 flex items-start gap-3 rounded-lg border border-success/25 bg-success/10 p-4 text-sm">
              <MailCheck className="mt-0.5 size-5 shrink-0 text-success" />
              <p>{sent}</p>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="mt-6 space-y-4">
              {mode === "signup" ? (
                <Field label="الاسم الكامل" htmlFor="name" error={errors["name"]}>
                  <Input
                    id="name"
                    autoComplete="name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </Field>
              ) : null}
              <Field label="البريد الإلكتروني" htmlFor="email" error={errors["email"]}>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
              {mode !== "forgot" ? (
                <Field label="كلمة المرور" htmlFor="password" error={errors["password"]}>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                </Field>
              ) : null}
              {errors["form"] ? (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {errors["form"]}
                </p>
              ) : null}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? <Loader2 className="animate-spin" /> : null}
                {text.action}
              </Button>
              {mode === "signin" ? (
                <button
                  type="button"
                  onClick={() => switchMode("forgot")}
                  className="block w-full text-center text-sm font-medium text-teal-strong hover:underline"
                >
                  نسيت كلمة المرور؟
                </button>
              ) : null}
            </form>
          )}

          <p className="mt-6 border-t pt-5 text-center text-sm text-muted-foreground">
            {mode === "signin" ? "جديد على PharmaTrack؟" : "لديك حساب بالفعل؟"}{" "}
            <button
              type="button"
              onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
              className="font-semibold text-teal-strong hover:underline"
            >
              {mode === "signin" ? "إنشاء حساب" : "تسجيل الدخول"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
