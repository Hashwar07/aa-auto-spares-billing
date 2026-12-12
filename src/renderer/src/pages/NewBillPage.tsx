import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Hash, Trash2 } from 'lucide-react'
import type { DiscountInput, PartyDto, PaymentMode, ProductDto, SaleInput, SerialDto } from '@shared/api'
import { calculateBill, type BillResult } from '@shared/billing'
import { amountInWords } from '@shared/words'
import { Alert, Button, Card, Field, Input, Modal, PageHeader, Select } from '@renderer/components/ui'
import { PartyPicker, ProductPicker, type PickerHandle } from '@renderer/components/pickers'
import { cn, unwrap } from '@renderer/lib/utils'
import { formatPaise, formatQty, newKey, paiseInput, today, tryBp, tryMilli, tryPaise } from '@renderer/lib/format'

interface Row {
  uid: string
  product: ProductDto
  qty: string
  rate: string
  discKind: 'amount' | 'percent'
  disc: string
  serialIds: number[]
  serialNos: string[]
}

function parseDiscount(kind: 'amount' | 'percent', s: string): DiscountInput | null | 'bad' {
  if (!s.trim()) return null
  if (kind === 'amount') {
    const p = tryPaise(s)
    return p === null ? 'bad' : p === 0 ? null : { kind: 'amount', paise: p }
  }
  const bp = tryBp(s)
  return bp === null ? 'bad' : bp === 0 ? null : { kind: 'percent', bp }
}

export function NewBillPage() {
  const { id } = useParams()
  const draftId = id ? Number(id) : null
  const navigate = useNavigate()
  const [key] = useState(newKey)

  const [customer, setCustomer] = useState<PartyDto | null>(null)
  const [billDate, setBillDate] = useState(today())
  const [rows, setRows] = useState<Row[]>([])
  const [billDiscKind, setBillDiscKind] = useState<'amount' | 'percent'>('amount')
  const [billDisc, setBillDisc] = useState('')
  const [received, setReceived] = useState('')
  const [receivedTouched, setReceivedTouched] = useState(false)
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [serialRow, setSerialRow] = useState<Row | null>(null)
  const [roundOff, setRoundOff] = useState(true)

  const picker = useRef<PickerHandle>(null)
  const qtyRefs = useRef(new Map<string, HTMLInputElement>())

  useEffect(() => {
    unwrap(window.api.settings.get()).then((st) => setRoundOff(st.roundOffToRupee), () => undefined)
  }, [])

  // Start with the walk-in customer, or load the draft being edited.
  useEffect(() => {
    if (draftId) {
      Promise.all([unwrap(window.api.sales.get(draftId)), unwrap(window.api.products.list({ includeInactive: true }))]).then(
        async ([s, products]) => {
          if (s.status !== 'draft') {
            navigate(`/sales/${s.id}`, { replace: true })
            return
          }
          const parties = await unwrap(window.api.customers.list('', true))
          setCustomer(parties.find((c) => c.id === s.customerId) ?? null)
          setBillDate(s.billDate)
          setNotes(s.notes)
          setBillDisc(paiseInput(s.billDiscountPaise))
          setRows(
            s.lines.flatMap((l) => {
              const product = products.find((p) => p.id === l.productId)
              if (!product) return []
              return [
                {
                  uid: newKey(),
                  product,
                  qty: formatQty(l.qtyMilli),
                  rate: paiseInput(l.ratePaise),
                  discKind: 'amount' as const,
                  disc: paiseInput(l.lineDiscountPaise),
                  serialIds: [],
                  serialNos: []
                }
              ]
            })
          )
        },
        (e) => setError(e.message)
      )
    } else {
      unwrap(window.api.customers.list('', false)).then((list) => setCustomer(list.find((c) => c.isWalkIn) ?? null))
    }
  }, [draftId, navigate])

  const addProduct = (p: ProductDto) => {
    const same = !p.trackSerial && rows.find((r) => r.product.id === p.id)
    if (same) {
      const q = tryMilli(same.qty) ?? 0
      setRows(rows.map((r) => (r.uid === same.uid ? { ...r, qty: formatQty(q + 1000) } : r)))
      setTimeout(() => qtyRefs.current.get(same.uid)?.select(), 0)
      return
    }
    const row: Row = {
      uid: newKey(),
      product: p,
      qty: p.trackSerial ? '0' : '1',
      rate: paiseInput(p.sellingPricePaise),
      discKind: 'amount',
      disc: '',
      serialIds: [],
      serialNos: []
    }
    setRows([...rows, row])
    if (p.trackSerial) setSerialRow(row)
    else setTimeout(() => qtyRefs.current.get(row.uid)?.select(), 0)
  }

  const update = (uid: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.uid === uid ? { ...r, ...patch } : r)))

  // Live totals. Any invalid number is reported instead of guessed.
  const calc = useMemo((): { bill: BillResult | null; problem: string | null; input: SaleInput['lines'] } => {
    const input: SaleInput['lines'] = []
    for (const [i, r] of rows.entries()) {
      const qty = tryMilli(r.qty)
      const rate = tryPaise(r.rate)
      const disc = parseDiscount(r.discKind, r.disc)
      if (qty === null || qty <= 0) return { bill: null, problem: `Line ${i + 1}: enter a quantity`, input }
      if (rate === null) return { bill: null, problem: `Line ${i + 1}: rate is not valid`, input }
      if (disc === 'bad') return { bill: null, problem: `Line ${i + 1}: discount is not valid`, input }
      input.push({ productId: r.product.id, qtyMilli: qty, ratePaise: rate, discount: disc, serialIds: r.serialIds })
    }
    if (!input.length) return { bill: null, problem: null, input }
    const bd = parseDiscount(billDiscKind, billDisc)
    if (bd === 'bad') return { bill: null, problem: 'Bill discount is not valid', input }
    try {
      const bill = calculateBill({
        scheme: 'composition',
        roundOffToRupee: roundOff,
        lines: input.map((l) => ({ qtyMilli: l.qtyMilli, ratePaise: l.ratePaise, discount: l.discount ?? undefined })),
        billDiscount: bd ?? undefined
      })
      return { bill, problem: null, input }
    } catch (e) {
      return { bill: null, problem: (e as Error).message, input }
    }
  }, [rows, billDisc, billDiscKind, roundOff])

  const total = calc.bill?.totalPaise ?? 0
  useEffect(() => {
    if (!receivedTouched) setReceived(paiseInput(total))
  }, [total, receivedTouched])

  const receivedPaise = tryPaise(received)
  const balance = receivedPaise === null ? null : total - receivedPaise

  async function save(finalize: boolean) {
    if (saving) return
    setError(null)
    if (!customer) return setError('Choose a customer')
    if (!rows.length) return setError('Add at least one item')
    if (calc.problem || !calc.bill) return setError(calc.problem ?? 'Check the items')
    if (receivedPaise === null) return setError('Amount received is not valid')
    const bd = parseDiscount(billDiscKind, billDisc)
    setSaving(true)
    try {
      const s = await unwrap(
        window.api.sales.save({
          idempotencyKey: key,
          draftId,
          customerId: customer.id,
          billDate,
          lines: calc.input,
          billDiscount: bd === 'bad' ? null : bd,
          notes,
          payment: finalize && receivedPaise > 0 ? { amountPaise: receivedPaise, mode, reference } : null,
          finalize
        })
      )
      navigate(`/sales/${s.id}${finalize ? '?new=1' : ''}`)
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  // F9 = save bill, F8 = save draft
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault()
        saveRef.current(true)
      } else if (e.key === 'F8') {
        e.preventDefault()
        saveRef.current(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    picker.current?.focus()
  }, [])

  return (
    <>
      <PageHeader
        title={draftId ? 'Edit draft bill' : 'New bill'}
        description="Bill of Supply · type a product and press Enter · F9 saves the bill · F8 saves a draft"
      />
      <div className="grid grid-cols-[1fr_320px] gap-5">
        <div className="space-y-4">
          <Card className="grid grid-cols-[1fr_180px] gap-4 p-4">
            <Field label="Customer">
              <PartyPicker type="customer" value={customer} onChange={setCustomer} />
              {customer && customer.balancePaise > 0 && (
                <p className="mt-1 text-xs text-amber-700">Already due: ₹{formatPaise(customer.balancePaise)}</p>
              )}
            </Field>
            <Field label="Bill date">
              <Input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
            </Field>
          </Card>

          <Card>
            <div className="border-b border-slate-200 p-3">
              <ProductPicker ref={picker} onPick={addProduct} />
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">Item</th>
                  <th className="w-24 px-3 py-2 font-medium">Qty</th>
                  <th className="w-28 px-3 py-2 font-medium">Rate (₹)</th>
                  <th className="w-36 px-3 py-2 font-medium">Discount</th>
                  <th className="w-28 px-3 py-2 text-right font-medium">Amount (₹)</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-10 text-center text-slate-500">
                      Search for a product above to add it to the bill.
                    </td>
                  </tr>
                )}
                {rows.map((r, i) => {
                  const qty = tryMilli(r.qty) ?? 0
                  const over = qty > r.product.stockMilli
                  const line = calc.bill?.lines[i]
                  return (
                    <tr key={r.uid} className="border-t border-slate-100 align-top">
                      <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{r.product.name}</div>
                        <div className={cn('text-xs', over ? 'font-medium text-red-600' : 'text-slate-500')}>
                          {r.product.partNo && `${r.product.partNo} · `}Stock {formatQty(r.product.stockMilli)} {r.product.unitName}
                          {over && ' · not enough stock'}
                        </div>
                        {r.product.trackSerial && (
                          <button
                            type="button"
                            className="mt-1 inline-flex items-center gap-1 text-xs text-brand-700 hover:underline"
                            onClick={() => setSerialRow(r)}
                          >
                            <Hash className="size-3" />
                            {r.serialNos.length ? r.serialNos.join(', ') : 'Choose serial numbers'}
                          </button>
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
                          disabled={r.product.trackSerial}
                          onChange={(e) => update(r.uid, { qty: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              picker.current?.focus()
                            }
                          }}
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <Input
                          className="h-8 text-right"
                          inputMode="decimal"
                          value={r.rate}
                          onChange={(e) => update(r.uid, { rate: e.target.value })}
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex">
                          <Input
                            className="h-8 rounded-r-none text-right"
                            inputMode="decimal"
                            value={r.disc}
                            onChange={(e) => update(r.uid, { disc: e.target.value })}
                          />
                          <button
                            type="button"
                            className="h-8 w-9 shrink-0 rounded-r-md border border-l-0 border-slate-300 bg-slate-50 text-xs text-slate-600 hover:bg-slate-100"
                            title="Switch between ₹ and %"
                            onClick={() => update(r.uid, { discKind: r.discKind === 'amount' ? 'percent' : 'amount' })}
                          >
                            {r.discKind === 'amount' ? '₹' : '%'}
                          </button>
                        </div>
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {line ? formatPaise(line.grossPaise - line.lineDiscountPaise) : '—'}
                      </td>
                      <td className="px-1 py-1.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-slate-400 hover:text-red-600"
                          title="Remove"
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
          <Field label="Note on bill (optional)">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. vehicle number, delivery details" />
          </Field>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Items total</span>
                <span className="tabular">{formatPaise((calc.bill?.subtotalPaise ?? 0) - (calc.bill?.lineDiscountPaise ?? 0))}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">Bill discount</span>
                <div className="flex w-36">
                  <Input
                    className="h-8 rounded-r-none text-right"
                    inputMode="decimal"
                    value={billDisc}
                    onChange={(e) => setBillDisc(e.target.value)}
                  />
                  <button
                    type="button"
                    className="h-8 w-9 shrink-0 rounded-r-md border border-l-0 border-slate-300 bg-slate-50 text-xs text-slate-600"
                    onClick={() => setBillDiscKind((k) => (k === 'amount' ? 'percent' : 'amount'))}
                  >
                    {billDiscKind === 'amount' ? '₹' : '%'}
                  </button>
                </div>
              </div>
              {!!calc.bill?.roundOffPaise && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Round off</span>
                  <span className="tabular">
                    {calc.bill.roundOffPaise > 0 ? '+' : '−'}
                    {formatPaise(Math.abs(calc.bill.roundOffPaise))}
                  </span>
                </div>
              )}
              <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
                <span className="font-medium">Total</span>
                <span className="tabular text-2xl font-semibold">₹{formatPaise(total)}</span>
              </div>
              {total > 0 && <p className="text-xs text-slate-500">{amountInWords(total)}</p>}
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <Field label="Amount received now (₹)">
              <Input
                inputMode="decimal"
                value={received}
                onChange={(e) => {
                  setReceivedTouched(true)
                  setReceived(e.target.value)
                }}
              />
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
                <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UPI ref" />
              </Field>
            </div>
            {balance !== null && balance > 0 && (
              <div className="flex justify-between text-sm font-medium text-amber-700">
                <span>Balance on credit</span>
                <span className="tabular">₹{formatPaise(balance)}</span>
              </div>
            )}
            {customer?.isWalkIn && balance !== null && balance > 0 && (
              <p className="text-xs text-slate-500">Cash customer must pay in full. Choose the customer's name to give credit.</p>
            )}
          </Card>

          {(error || calc.problem) && <Alert>{error ?? calc.problem}</Alert>}

          <div className="space-y-2">
            <Button className="h-11 w-full text-base" onClick={() => save(true)} disabled={saving || !rows.length}>
              {saving ? 'Saving…' : 'Save bill (F9)'}
            </Button>
            <Button variant="outline" className="w-full" onClick={() => save(false)} disabled={saving || !rows.length}>
              Save as draft (F8)
            </Button>
          </div>
        </div>
      </div>

      <SerialChooser
        row={serialRow}
        onClose={() => setSerialRow(null)}
        onDone={(ids, nos) => {
          if (serialRow) update(serialRow.uid, { serialIds: ids, serialNos: nos, qty: String(ids.length) })
          setSerialRow(null)
          picker.current?.focus()
        }}
      />
    </>
  )
}

function SerialChooser({
  row,
  onClose,
  onDone
}: {
  row: Row | null
  onClose: () => void
  onDone: (ids: number[], nos: string[]) => void
}) {
  const [serials, setSerials] = useState<SerialDto[]>([])
  const [picked, setPicked] = useState<number[]>([])

  useEffect(() => {
    if (!row) return
    setPicked(row.serialIds)
    unwrap(window.api.stock.serials(row.product.id, 'in_stock')).then(setSerials, () => setSerials([]))
  }, [row])

  return (
    <Modal
      open={!!row}
      title={`Serial numbers · ${row?.product.name ?? ''}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() =>
              onDone(
                picked,
                serials.filter((s) => picked.includes(s.id)).map((s) => s.serialNo)
              )
            }
          >
            Use {picked.length} selected
          </Button>
        </>
      }
    >
      {serials.length === 0 ? (
        <p className="text-sm text-slate-500">No serial numbers in stock for this product. Add them through a purchase entry.</p>
      ) : (
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {serials.map((s) => (
            <label key={s.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                checked={picked.includes(s.id)}
                onChange={(e) => setPicked((p) => (e.target.checked ? [...p, s.id] : p.filter((x) => x !== s.id)))}
              />
              <span className="font-mono">{s.serialNo}</span>
            </label>
          ))}
        </div>
      )}
    </Modal>
  )
}
