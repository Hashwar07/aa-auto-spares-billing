import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import type { PartyDto, PaymentMode, ProductDto, PurchaseLineInput } from '@shared/api'
import { lineAmount, percentOf, roundToRupee } from '@shared/money'
import { Alert, Button, Card, Field, Input, PageHeader, Select, Textarea } from '@renderer/components/ui'
import { PartyPicker, ProductPicker, type PickerHandle } from '@renderer/components/pickers'
import { unwrap } from '@renderer/lib/utils'
import { formatPaise, formatQty, newKey, paiseInput, today, tryBp, tryMilli, tryPaise } from '@renderer/lib/format'
import { PartyForm } from './PartiesPage'

interface Row {
  uid: string
  product: ProductDto
  qty: string
  rate: string
  gst: string
  serials: string
}

export function NewPurchasePage() {
  const navigate = useNavigate()
  const [key] = useState(newKey)
  const [vendor, setVendor] = useState<PartyDto | null>(null)
  const [vendorFormOpen, setVendorFormOpen] = useState(false)
  const [billNo, setBillNo] = useState('')
  const [billDate, setBillDate] = useState(today())
  const [hasGst, setHasGst] = useState(true)
  const [rows, setRows] = useState<Row[]>([])
  const [other, setOther] = useState('')
  const [roundOff, setRoundOff] = useState(true)
  const [paid, setPaid] = useState('')
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const picker = useRef<PickerHandle>(null)
  const qtyRefs = useRef(new Map<string, HTMLInputElement>())

  function addProduct(p: ProductDto) {
    const row: Row = { uid: newKey(), product: p, qty: '1', rate: paiseInput(p.purchasePricePaise), gst: '18', serials: '' }
    setRows([...rows, row])
    setTimeout(() => qtyRefs.current.get(row.uid)?.select(), 0)
  }

  const update = (uid: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.uid === uid ? { ...r, ...patch } : r)))

  const calc = useMemo(() => {
    const lines: PurchaseLineInput[] = []
    let subtotal = 0
    let gst = 0
    const perLine: { taxable: number; gst: number }[] = []
    for (const [i, r] of rows.entries()) {
      const qty = tryMilli(r.qty)
      const rate = tryPaise(r.rate)
      const bp = hasGst ? tryBp(r.gst) : 0
      if (qty === null || qty <= 0) return { problem: `Line ${i + 1}: enter a quantity`, lines, perLine, subtotal, gst, total: 0, roundOffPaise: 0 }
      if (rate === null) return { problem: `Line ${i + 1}: rate is not valid`, lines, perLine, subtotal, gst, total: 0, roundOffPaise: 0 }
      if (bp === null || bp > 10000) return { problem: `Line ${i + 1}: GST % is not valid`, lines, perLine, subtotal, gst, total: 0, roundOffPaise: 0 }
      const taxable = lineAmount(rate, qty)
      const g = percentOf(taxable, bp)
      subtotal += taxable
      gst += g
      perLine.push({ taxable, gst: g })
      lines.push({
        productId: r.product.id,
        qtyMilli: qty,
        ratePaise: rate,
        gstRateBp: bp,
        serials: r.product.trackSerial ? r.serials.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean) : []
      })
    }
    const otherPaise = tryPaise(other)
    if (otherPaise === null) return { problem: 'Other charges is not a valid amount', lines, perLine, subtotal, gst, total: 0, roundOffPaise: 0 }
    const before = subtotal + gst + otherPaise
    const r = roundOff ? roundToRupee(before) : { totalPaise: before, roundOffPaise: 0 }
    return { problem: null, lines, perLine, subtotal, gst, total: r.totalPaise, roundOffPaise: r.roundOffPaise, otherPaise }
  }, [rows, other, roundOff, hasGst])

  async function save() {
    if (saving) return
    setError(null)
    if (!vendor) return setError('Choose the vendor')
    if (!rows.length) return setError('Add at least one item')
    if (calc.problem) return setError(calc.problem)
    const paidPaise = tryPaise(paid)
    if (paidPaise === null) return setError('Amount paid is not valid')
    setSaving(true)
    try {
      const p = await unwrap(
        window.api.purchases.create({
          idempotencyKey: key,
          vendorId: vendor.id,
          vendorBillNo: billNo,
          vendorBillDate: billDate,
          hasGst,
          lines: calc.lines,
          otherChargesPaise: calc.otherPaise ?? 0,
          roundOff,
          notes,
          payment: paidPaise > 0 ? { amountPaise: paidPaise, mode, reference } : null
        })
      )
      navigate(`/purchases/${p.id}?new=1`)
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader title="New purchase" description="Enter the wholesaler's bill. Saving adds the items to stock." />
      <div className="grid grid-cols-[1fr_320px] gap-5">
        <div className="space-y-4">
          <Card className="grid grid-cols-[1fr_160px_160px] gap-4 p-4">
            <Field label="Vendor (wholesaler)">
              <div className="flex gap-2">
                <div className="flex-1">
                  <PartyPicker type="vendor" value={vendor} onChange={setVendor} autoFocus />
                </div>
                <Button variant="outline" size="icon" title="Add vendor" onClick={() => setVendorFormOpen(true)}>
                  <Plus />
                </Button>
              </div>
            </Field>
            <Field label="Vendor bill no.">
              <Input value={billNo} onChange={(e) => setBillNo(e.target.value)} />
            </Field>
            <Field label="Bill date">
              <Input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
            </Field>
            <label className="col-span-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={hasGst} onChange={(e) => setHasGst(e.target.checked)} />
              Vendor's bill has GST (the GST paid is added to the cost of the items)
            </label>
          </Card>

          <Card>
            <div className="border-b border-slate-200 p-3">
              <ProductPicker ref={picker} onPick={addProduct} showCost placeholder="Type product name or part number to add" />
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Item</th>
                  <th className="w-24 px-3 py-2 font-medium">Qty</th>
                  <th className="w-28 px-3 py-2 font-medium">Rate (₹)</th>
                  {hasGst && <th className="w-20 px-3 py-2 font-medium">GST %</th>}
                  <th className="w-28 px-3 py-2 text-right font-medium">Amount (₹)</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-10 text-center text-slate-500">
                      Search for a product above. Add new products in Masters → Products first.
                    </td>
                  </tr>
                )}
                {rows.map((r, i) => {
                  const line = calc.perLine[i]
                  return (
                    <tr key={r.uid} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{r.product.name}</div>
                        <div className="text-xs text-slate-500">
                          {r.product.partNo && `${r.product.partNo} · `}In stock {formatQty(r.product.stockMilli)} {r.product.unitName}
                        </div>
                        {r.product.trackSerial && (
                          <Textarea
                            className="mt-1 min-h-14 font-mono text-xs"
                            placeholder="Serial numbers, one per line"
                            value={r.serials}
                            onChange={(e) => update(r.uid, { serials: e.target.value })}
                          />
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        <Input
                          ref={(el) => {
                            if (el) qtyRefs.current.set(r.uid, el)
                            else qtyRefs.current.delete(r.uid)
                          }}
                          className="h-8 text-right"
                          inputMode="decimal"
                          value={r.qty}
                          onChange={(e) => update(r.uid, { qty: e.target.value })}
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <Input
                          className="h-8 text-right"
                          inputMode="decimal"
                          value={r.rate}
                          onChange={(e) => update(r.uid, { rate: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              picker.current?.focus()
                            }
                          }}
                        />
                      </td>
                      {hasGst && (
                        <td className="px-3 py-1.5">
                          <Input className="h-8 text-right" inputMode="decimal" value={r.gst} onChange={(e) => update(r.uid, { gst: e.target.value })} />
                        </td>
                      )}
                      <td className="tabular px-3 py-2 text-right">
                        {line ? formatPaise(line.taxable + line.gst) : '—'}
                        {line && line.gst > 0 && <div className="text-xs text-slate-500">incl. GST {formatPaise(line.gst)}</div>}
                      </td>
                      <td className="px-1 py-1.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-slate-400 hover:text-red-600"
                          onClick={() => setRows((rs) => rs.filter((x) => x.uid !== r.uid))}
                        >
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Card>
          <Field label="Note (optional)">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>

        <div className="space-y-4">
          <Card className="space-y-2 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Items</span>
              <span className="tabular">{formatPaise(calc.subtotal)}</span>
            </div>
            {hasGst && (
              <div className="flex justify-between">
                <span className="text-slate-500">GST</span>
                <span className="tabular">{formatPaise(calc.gst)}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Transport / other</span>
              <Input className="h-8 w-28 text-right" inputMode="decimal" value={other} onChange={(e) => setOther(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-slate-500">
              <input type="checkbox" checked={roundOff} onChange={(e) => setRoundOff(e.target.checked)} /> Round off to rupee
            </label>
            {!!calc.roundOffPaise && (
              <div className="flex justify-between">
                <span className="text-slate-500">Round off</span>
                <span className="tabular">{formatPaise(calc.roundOffPaise)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
              <span className="font-medium">Bill total</span>
              <span className="tabular text-2xl font-semibold">₹{formatPaise(calc.total)}</span>
            </div>
          </Card>
          <Card className="space-y-3 p-4">
            <Field label="Paid to vendor now (₹)" hint="Leave empty if this bill is on credit">
              <Input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Mode">
                <Select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank">Bank</option>
                </Select>
              </Field>
              <Field label="Reference">
                <Input value={reference} onChange={(e) => setReference(e.target.value)} />
              </Field>
            </div>
          </Card>
          {(error || calc.problem) && <Alert>{error ?? calc.problem}</Alert>}
          <Button className="h-11 w-full text-base" onClick={save} disabled={saving || !rows.length}>
            {saving ? 'Saving…' : 'Save purchase'}
          </Button>
        </div>
      </div>
      <PartyForm
        type="vendor"
        party={null}
        open={vendorFormOpen}
        onClose={() => setVendorFormOpen(false)}
        onSaved={(v) => {
          setVendorFormOpen(false)
          setVendor(v)
        }}
      />
    </>
  )
}
