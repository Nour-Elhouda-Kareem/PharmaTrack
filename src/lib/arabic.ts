// Arabic wording for values that are stored in English (categories, units, roles, payment
// methods, system notes and database messages). Stored values never change; only what is shown.

const CATEGORY_LABELS: Record<string, string> = {
  "Pain Relief": "مسكنات الألم",
  Antibiotics: "مضادات حيوية",
  Allergy: "الحساسية",
  Digestive: "الجهاز الهضمي",
  Diabetes: "السكري",
  Cardiovascular: "القلب والأوعية الدموية",
  Vitamins: "فيتامينات",
  Respiratory: "الجهاز التنفسي",
  "Skin Care": "العناية بالبشرة",
  General: "عام",
};

const UNIT_LABELS: Record<string, string> = {
  Box: "علبة",
  Bottle: "زجاجة",
  Strip: "شريط",
  Tube: "أنبوب",
  Piece: "قطعة",
  Pack: "عبوة",
  Vial: "قارورة",
};

export function categoryLabel(value: string): string {
  return CATEGORY_LABELS[value] ?? value;
}

export function unitLabel(value: string): string {
  return UNIT_LABELS[value] ?? value;
}

export function roleLabel(role: string | null): string {
  if (role === "manager") return "مدير";
  if (role === "pharmacist") return "موظف";
  return "بدون صلاحية";
}

export function paymentLabel(method: string): string {
  if (method === "cash") return "نقدًا";
  if (method === "card") return "بطاقة";
  return method;
}

const SYSTEM_TEXT: Record<string, string> = {
  Sale: "بيع",
  "Purchase received": "استلام مشتريات",
  "Opening stock": "رصيد افتتاحي",
  OPENING: "افتتاحي",
  System: "النظام",
};

/** Notes and names the system writes itself; anything a person typed is shown as typed. */
export function systemText(value: string): string {
  return SYSTEM_TEXT[value] ?? value;
}

/** "3 أيام", "يومان", "25 يومًا" — Arabic counts for days. */
export function daysText(count: number): string {
  if (count === 1) return "يوم واحد";
  if (count === 2) return "يومان";
  if (count >= 3 && count <= 10) return `${count} أيام`;
  return `${count} يومًا`;
}

const ERROR_TEXT: Record<string, string> = {
  "You are not allowed to record sales.": "غير مسموح لك بتسجيل المبيعات.",
  "Discount cannot be negative.": "لا يمكن أن يكون الخصم سالبًا.",
  "Only managers can apply discounts.": "الخصم متاح للمدير فقط.",
  "The cart is empty.": "السلة فارغة.",
  "Quantities must be greater than zero.": "يجب أن تكون الكميات أكبر من صفر.",
  "A medicine in the cart no longer exists.": "أحد الأدوية في السلة لم يعد موجودًا.",
  "Discount cannot be more than the subtotal.": "لا يمكن أن يتجاوز الخصم المجموع الفرعي.",
  "You are not allowed to create purchases.": "غير مسموح لك بإنشاء المشتريات.",
  "Add at least one medicine to the purchase.": "أضف دواءً واحدًا على الأقل إلى طلب الشراء.",
  "You are not allowed to receive purchases.": "غير مسموح لك باستلام المشتريات.",
  "Purchase not found.": "طلب الشراء غير موجود.",
  "This purchase has already been received.": "تم استلام هذا الطلب مسبقًا.",
  "You are not allowed to adjust stock.": "غير مسموح لك بتعديل المخزون.",
  "Invalid adjustment type.": "نوع التعديل غير صالح.",
  "Enter a quantity other than zero.": "أدخل كمية غير الصفر.",
  "A removal must reduce stock.": "الإتلاف يجب أن يُنقص المخزون.",
  "A reason is required.": "السبب مطلوب.",
  "Batch not found.": "التشغيلة غير موجودة.",
  "No data returned.": "لم يتم العثور على بيانات.",
  "Only managers can manage staff.": "إدارة الموظفين متاحة للمدير فقط.",
  "This email is already registered.": "هذا البريد الإلكتروني مسجّل مسبقًا.",
  "You cannot deactivate your own account.": "لا يمكنك إيقاف حسابك.",
  "You cannot change your own role.": "لا يمكنك تغيير صلاحيتك.",
  "Staff member not found.": "الموظف غير موجود.",
  "Could not save the staff account.": "تعذّر حفظ حساب الموظف.",
  "User already registered": "هذا البريد الإلكتروني مسجّل مسبقًا.",
  "Failed to fetch": "تعذّر الاتصال. تحقق من الإنترنت وحاول مجددًا.",
};

const ERROR_PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [
    /^Not enough stock for (.+): only (\d+) available\.$/,
    (m) => `الكمية غير كافية من ${m[1] ?? ""}: المتوفر ${m[2] ?? "0"} فقط.`,
  ],
  [
    /^Stock cannot go below zero: this batch only has (\d+)\.$/,
    (m) => `لا يمكن أن ينزل المخزون تحت الصفر: هذه التشغيلة فيها ${m[1] ?? "0"} فقط.`,
  ],
  [/rate limit|security purposes/i, () => "محاولات كثيرة. انتظر قليلًا ثم حاول مجددًا."],
  [/password.*(weak|pwned|leaked|known)/i, () => "كلمة المرور ضعيفة أو معروفة. اختر كلمة أقوى."],
  [/different from the old password/i, () => "اختر كلمة مرور مختلفة عن السابقة."],
  [/unauthorized/i, () => "انتهت الجلسة. سجّل الدخول مجددًا."],
  [/row-level security|permission denied/i, () => "ليست لديك صلاحية لهذا الإجراء."],
];

/** Arabic text for a known database or sign-in message; unknown messages pass through. */
export function translateError(message: string): string {
  const exact = ERROR_TEXT[message];
  if (exact) return exact;
  for (const [pattern, build] of ERROR_PATTERNS) {
    const match = message.match(pattern);
    if (match) return build(match);
  }
  return message;
}
