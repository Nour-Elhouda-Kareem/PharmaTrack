import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BrandMark, BrandName, formatDateTime } from "@/components/pharma/shared";
import { paymentLabel, systemText } from "@/lib/arabic";
import { formatMoney } from "@/lib/pharmacy";
import type { SaleRow } from "@/lib/queries";

export function Receipt({ sale }: { sale: SaleRow }) {
  return (
    <div className="print-area rounded-lg border bg-card p-5 text-sm">
      <div className="flex flex-col items-center gap-1 border-b border-dashed pb-4 text-center">
        <div className="flex items-center gap-2">
          <BrandMark />
          <BrandName />
        </div>
        <p className="text-xs text-muted-foreground">إيصال بيع</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-dashed py-3 text-xs">
        <dt className="text-muted-foreground">رقم الإيصال</dt>
        <dd className="text-end font-semibold"><bdi dir="ltr">{sale.receipt_number}</bdi></dd>
        <dt className="text-muted-foreground">التاريخ</dt>
        <dd className="text-end">{formatDateTime(sale.created_at)}</dd>
        <dt className="text-muted-foreground">الموظف</dt>
        <dd className="text-end"><bdi>{systemText(sale.cashier_name) || "—"}</bdi></dd>
        <dt className="text-muted-foreground">طريقة الدفع</dt>
        <dd className="text-end">{paymentLabel(sale.payment_method)}</dd>
      </dl>
      <table className="w-full border-b border-dashed text-xs">
        <thead>
          <tr className="text-start text-muted-foreground">
            <th className="py-2 font-medium">الصنف</th>
            <th className="py-2 text-end font-medium">الكمية</th>
            <th className="py-2 text-end font-medium">السعر</th>
            <th className="py-2 text-end font-medium">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {sale.sale_items.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="py-1.5 pe-2">
                <span className="font-semibold"><bdi>{item.medicine_name}</bdi></span>
                <span className="block text-[11px] text-muted-foreground">
                  تشغيلة <bdi dir="ltr">{item.batch_number}</bdi>
                </span>
              </td>
              <td className="py-1.5 text-end tabular-nums">{item.quantity}</td>
              <td className="py-1.5 text-end tabular-nums">{formatMoney(item.unit_price)}</td>
              <td className="py-1.5 text-end tabular-nums">{formatMoney(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="grid grid-cols-2 gap-y-1 pt-3">
        <dt className="text-muted-foreground">المجموع الفرعي</dt>
        <dd className="text-end tabular-nums">{formatMoney(sale.subtotal)}</dd>
        {sale.discount > 0 ? (
          <>
            <dt className="text-muted-foreground">الخصم</dt>
            <dd className="text-end tabular-nums">
              <span dir="ltr">−{formatMoney(sale.discount)}</span>
            </dd>
          </>
        ) : null}
        <dt className="text-base font-bold">الإجمالي</dt>
        <dd className="text-end text-base font-bold tabular-nums">{formatMoney(sale.total)}</dd>
      </dl>
      <p className="mt-4 text-center text-xs text-muted-foreground">
        شكرًا لكم. مع تمنياتنا لكم بدوام الصحة.
      </p>
    </div>
  );
}

export function ReceiptDialog({ sale, onClose }: { sale: SaleRow | null; onClose: () => void }) {
  return (
    <Dialog open={sale !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>إيصال {sale?.receipt_number}</DialogTitle>
          <DialogDescription>اطبع هذا الإيصال أو احتفظ به في سجلاتك.</DialogDescription>
        </DialogHeader>
        {sale ? <Receipt sale={sale} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            إغلاق
          </Button>
          <Button onClick={() => window.print()}>
            <Printer />
            طباعة الإيصال
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
