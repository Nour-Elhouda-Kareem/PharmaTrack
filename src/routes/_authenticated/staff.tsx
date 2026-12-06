import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { KeyRound, Loader2, Pencil, UserCheck, UserPlus, UserX } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EmptyRow,
  Field,
  PageIntro,
  PageLoading,
  Panel,
  Pill,
  RouteError,
  RouteNotFound,
  SearchInput,
  Toolbar,
  formatDate,
} from "@/components/pharma/shared";
import { useMe } from "@/hooks/use-me";
import { roleLabel } from "@/lib/arabic";
import {
  errorMessage,
  fieldErrors,
  staffCreateSchema,
  staffPasswordSchema,
  staffUpdateSchema,
} from "@/lib/pharmacy";
import { meQuery, refreshPharmacy, staffQuery, type StaffMember } from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";
import { createStaff, resetPassword, setStaffStatus, updateStaff } from "@/lib/staff.functions";

interface Search {
  q?: string | undefined;
  role?: string | undefined;
  status?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/staff")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: searchString(s, "q"),
    role: searchString(s, "role"),
    status: searchString(s, "status"),
  }),
  // Only managers may open this page; the server and database refuse everyone else as well.
  loader: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(
      meQuery(context.user.id, context.user.email),
    );
    if (me.role !== "manager") throw redirect({ to: "/dashboard" });
    await context.queryClient.ensureQueryData(staffQuery);
  },
  head: () => pageHead("إدارة الموظفين", "أضف حسابات الموظفين وحدّد صلاحياتهم وفعّلها أو أوقفها."),
  component: StaffPage,
  pendingComponent: PageLoading,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Dialogs =
  | { kind: "add" }
  | { kind: "edit"; person: StaffMember }
  | { kind: "password"; person: StaffMember }
  | { kind: "status"; person: StaffMember }
  | null;

function StaffPage() {
  const me = useMe();
  const { q = "", role = "all", status = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: staff } = useSuspenseQuery(staffQuery);
  const [dialog, setDialog] = useState<Dialogs>(null);

  // If the role is taken away while this page is open, leave it.
  useEffect(() => {
    if (me.role !== "manager") void navigate({ to: "/dashboard", replace: true });
  }, [me.role, navigate]);
  if (me.role !== "manager") return null;

  const setSearch = (patch: Search) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  const term = q.trim().toLowerCase();
  const rows = staff.filter(
    (p) =>
      (role === "all" || (p.role ?? "none") === role) &&
      (status === "all" || (status === "active") === p.active) &&
      (term === "" || p.name.toLowerCase().includes(term) || p.email.toLowerCase().includes(term)),
  );
  const close = () => setDialog(null);

  return (
    <>
      <PageIntro
        title="إدارة الموظفين"
        description={`عدد الحسابات المسجلة: ${staff.length}`}
        actions={
          <Button onClick={() => setDialog({ kind: "add" })}>
            <UserPlus />
            إضافة موظف
          </Button>
        }
      />
      <Panel>
        <Toolbar>
          <SearchInput
            label="البحث في الموظفين"
            placeholder="ابحث بالاسم أو البريد الإلكتروني"
            value={q}
            onChange={(value) => void setSearch({ q: value || undefined })}
          />
          <Select
            value={role}
            onValueChange={(value) => void setSearch({ role: value === "all" ? undefined : value })}
          >
            <SelectTrigger className="sm:w-40" aria-label="تصفية حسب الصلاحية">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الصلاحيات</SelectItem>
              <SelectItem value="manager">مدير</SelectItem>
              <SelectItem value="pharmacist">موظف</SelectItem>
              <SelectItem value="none">بدون صلاحية</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={status}
            onValueChange={(value) =>
              void setSearch({ status: value === "all" ? undefined : value })
            }
          >
            <SelectTrigger className="sm:w-40" aria-label="تصفية حسب حالة الحساب">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الحالات</SelectItem>
              <SelectItem value="active">نشط</SelectItem>
              <SelectItem value="inactive">موقوف</SelectItem>
            </SelectContent>
          </Select>
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>الاسم الكامل</TableHead>
              <TableHead>البريد الإلكتروني</TableHead>
              <TableHead>الصلاحية</TableHead>
              <TableHead>حالة الحساب</TableHead>
              <TableHead>تاريخ الإنشاء</TableHead>
              <TableHead className="text-end">الإجراءات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={6}>لا يوجد موظفون يطابقون بحثك.</EmptyRow>
            ) : (
              rows.map((person) => {
                const self = person.id === me.id;
                return (
                  <TableRow key={person.id}>
                    <TableCell className="min-w-36 font-semibold">
                      <bdi>{person.name}</bdi>
                      {self ? (
                        <span className="ms-2 text-xs font-normal text-muted-foreground">(أنت)</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <bdi dir="ltr">{person.email}</bdi>
                    </TableCell>
                    <TableCell>
                      <Pill
                        kind={
                          person.role === "manager" ? "info" : person.role ? "success" : "neutral"
                        }
                      >
                        {roleLabel(person.role)}
                      </Pill>
                    </TableCell>
                    <TableCell>
                      <Pill kind={person.active ? "success" : "danger"}>
                        {person.active ? "نشط" : "موقوف"}
                      </Pill>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(person.created_at.slice(0, 10))}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`تعديل ${person.name}`}
                          title="تعديل البيانات والصلاحية"
                          onClick={() => setDialog({ kind: "edit", person })}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`إعادة تعيين كلمة مرور ${person.name}`}
                          title="إعادة تعيين كلمة المرور"
                          onClick={() => setDialog({ kind: "password", person })}
                        >
                          <KeyRound />
                        </Button>
                        {self ? null : (
                          <Button
                            variant="ghost"
                            size="icon"
                            className={person.active ? "text-destructive hover:text-destructive" : ""}
                            aria-label={`${person.active ? "إيقاف" : "تفعيل"} حساب ${person.name}`}
                            title={person.active ? "إيقاف الحساب" : "تفعيل الحساب"}
                            onClick={() => setDialog({ kind: "status", person })}
                          >
                            {person.active ? <UserX /> : <UserCheck />}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Panel>

      {dialog?.kind === "add" ? <StaffForm person={null} self={false} onClose={close} /> : null}
      {dialog?.kind === "edit" ? (
        <StaffForm person={dialog.person} self={dialog.person.id === me.id} onClose={close} />
      ) : null}
      {dialog?.kind === "password" ? (
        <PasswordForm person={dialog.person} onClose={close} />
      ) : null}
      {dialog?.kind === "status" ? <StatusConfirm person={dialog.person} onClose={close} /> : null}
    </>
  );
}

function SaveButton({ pending, children }: { pending: boolean; children: string }) {
  return (
    <Button type="submit" disabled={pending}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

function StaffForm({
  person,
  self,
  onClose,
}: {
  person: StaffMember | null;
  self: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const create = useServerFn(createStaff);
  const update = useServerFn(updateStaff);
  const [form, setForm] = useState({
    full_name: person?.name === person?.email ? "" : (person?.name ?? ""),
    email: person?.email ?? "",
    password: "",
    confirm: "",
    role: person?.role ?? (person ? "" : "pharmacist"),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });

  const save = useMutation({
    mutationFn: async () => {
      if (person) {
        const data = staffUpdateSchema.parse({ ...form, id: person.id });
        await update({ data });
      } else {
        await create({ data: staffCreateSchema.parse(form) });
      }
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success(person ? "تم تحديث بيانات الموظف" : "تم إنشاء حساب الموظف");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = person
      ? staffUpdateSchema.safeParse({ ...form, id: person.id })
      : staffCreateSchema.safeParse(form);
    const found = parsed.success ? {} : fieldErrors(parsed.error.issues);
    if (!person && !found["password"] && form.password !== form.confirm) {
      found["confirm"] = "كلمتا المرور غير متطابقتين";
    }
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{person ? "تعديل بيانات الموظف" : "إضافة موظف"}</DialogTitle>
          <DialogDescription>
            {person
              ? "عدّل الاسم أو البريد الإلكتروني أو الصلاحية."
              : "أنشئ حسابًا للموظف وسلّمه البريد وكلمة المرور ليسجّل الدخول."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="الاسم الكامل" htmlFor="st-name" error={errors["full_name"]}>
            <Input
              id="st-name"
              dir="auto"
              autoComplete="off"
              value={form.full_name}
              onChange={(e) => set("full_name", e.target.value)}
            />
          </Field>
          <Field label="البريد الإلكتروني" htmlFor="st-email" error={errors["email"]}>
            <Input
              id="st-email"
              type="email"
              dir="ltr"
              autoComplete="off"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
            />
          </Field>
          {person ? null : (
            <>
              <Field label="كلمة المرور" htmlFor="st-password" error={errors["password"]}>
                <Input
                  id="st-password"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => set("password", e.target.value)}
                />
              </Field>
              <Field label="تأكيد كلمة المرور" htmlFor="st-confirm" error={errors["confirm"]}>
                <Input
                  id="st-confirm"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={form.confirm}
                  onChange={(e) => set("confirm", e.target.value)}
                />
              </Field>
            </>
          )}
          <Field
            label="الصلاحية"
            htmlFor="st-role"
            error={errors["role"]}
            className="sm:col-span-2"
          >
            <Select value={form.role} disabled={self} onValueChange={(value) => set("role", value)}>
              <SelectTrigger id="st-role">
                <SelectValue placeholder="اختر الصلاحية" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pharmacist">موظف — يعمل على الأدوية والمخزون والمبيعات</SelectItem>
                <SelectItem value="manager">مدير — كل الصلاحيات وإدارة الموظفين</SelectItem>
              </SelectContent>
            </Select>
            {self ? (
              <p className="text-xs text-muted-foreground">لا يمكنك تغيير صلاحيتك بنفسك.</p>
            ) : null}
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              إلغاء
            </Button>
            <SaveButton pending={save.isPending}>{person ? "حفظ التغييرات" : "إنشاء الحساب"}</SaveButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordForm({ person, onClose }: { person: StaffMember; onClose: () => void }) {
  const reset = useServerFn(resetPassword);
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: async () => {
      await reset({ data: staffPasswordSchema.parse({ id: person.id, password: form.password }) });
    },
    onSuccess: () => {
      toast.success("تم تعيين كلمة المرور الجديدة");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = staffPasswordSchema.safeParse({ id: person.id, password: form.password });
    const found = parsed.success ? {} : fieldErrors(parsed.error.issues);
    if (!found["password"] && form.password !== form.confirm) {
      found["confirm"] = "كلمتا المرور غير متطابقتين";
    }
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>إعادة تعيين كلمة المرور</DialogTitle>
          <DialogDescription>
            اختر كلمة مرور جديدة لحساب <bdi>{person.name}</bdi> وسلّمها له. لا تُعرض كلمات المرور
            المحفوظة لأي أحد.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <Field label="كلمة المرور الجديدة" htmlFor="pw-new" error={errors["password"]}>
            <Input
              id="pw-new"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </Field>
          <Field label="تأكيد كلمة المرور" htmlFor="pw-confirm" error={errors["confirm"]}>
            <Input
              id="pw-confirm"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={form.confirm}
              onChange={(e) => setForm({ ...form, confirm: e.target.value })}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              إلغاء
            </Button>
            <SaveButton pending={save.isPending}>حفظ كلمة المرور</SaveButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StatusConfirm({ person, onClose }: { person: StaffMember; onClose: () => void }) {
  const queryClient = useQueryClient();
  const setStatus = useServerFn(setStaffStatus);
  const activate = !person.active;

  const save = useMutation({
    mutationFn: async () => {
      await setStatus({ data: { id: person.id, active: activate } });
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success(activate ? "تم تفعيل الحساب" : "تم إيقاف الحساب");
      onClose();
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      onClose();
    },
  });

  return (
    <AlertDialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{activate ? "تفعيل الحساب؟" : "إيقاف الحساب؟"}</AlertDialogTitle>
          <AlertDialogDescription>
            {activate ? (
              <>
                سيتمكن <bdi>{person.name}</bdi> من تسجيل الدخول والعمل مجددًا.
              </>
            ) : (
              <>
                لن يتمكن <bdi>{person.name}</bdi> من تسجيل الدخول أو الوصول إلى أي بيانات. تبقى
                سجلاته السابقة محفوظة ويمكنك تفعيل الحساب لاحقًا.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={save.isPending}>إلغاء</AlertDialogCancel>
          <AlertDialogAction
            disabled={save.isPending}
            onClick={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            {activate ? "تفعيل" : "إيقاف الحساب"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
