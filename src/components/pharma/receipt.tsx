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
        <p className="text-xs text-muted-foreground">Sales receipt</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-dashed py-3 text-xs">
        <dt className="text-muted-foreground">Receipt no.</dt>
        <dd className="text-right font-semibold">{sale.receipt_number}</dd>
        <dt className="text-muted-foreground">Date</dt>
        <dd className="text-right">{formatDateTime(sale.created_at)}</dd>
        <dt className="text-muted-foreground">Served by</dt>
        <dd className="text-right">{sale.cashier_name || "—"}</dd>
        <dt className="text-muted-foreground">Payment</dt>
        <dd className="text-right capitalize">{sale.payment_method}</dd>
      </dl>
      <table className="w-full border-b border-dashed text-xs">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="py-2 font-medium">Item</th>
            <th className="py-2 text-right font-medium">Qty</th>
            <th className="py-2 text-right font-medium">Price</th>
            <th className="py-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {sale.sale_items.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="py-1.5 pr-2">
                <span className="font-semibold">{item.medicine_name}</span>
                <span className="block text-[11px] text-muted-foreground">
                  Batch {item.batch_number}
                </span>
              </td>
              <td className="py-1.5 text-right tabular-nums">{item.quantity}</td>
              <td className="py-1.5 text-right tabular-nums">{formatMoney(item.unit_price)}</td>
              <td className="py-1.5 text-right tabular-nums">{formatMoney(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="grid grid-cols-2 gap-y-1 pt-3">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="text-right tabular-nums">{formatMoney(sale.subtotal)}</dd>
        {sale.discount > 0 ? (
          <>
            <dt className="text-muted-foreground">Discount</dt>
            <dd className="text-right tabular-nums">−{formatMoney(sale.discount)}</dd>
          </>
        ) : null}
        <dt className="text-base font-bold">Total</dt>
        <dd className="text-right text-base font-bold tabular-nums">{formatMoney(sale.total)}</dd>
      </dl>
      <p className="mt-4 text-center text-xs text-muted-foreground">
        Thank you. We wish you good health.
      </p>
    </div>
  );
}

export function ReceiptDialog({ sale, onClose }: { sale: SaleRow | null; onClose: () => void }) {
  return (
    <Dialog open={sale !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Receipt {sale?.receipt_number}</DialogTitle>
          <DialogDescription>Print this receipt or keep it for your records.</DialogDescription>
        </DialogHeader>
        {sale ? <Receipt sale={sale} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => window.print()}>
            <Printer />
            Print receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
