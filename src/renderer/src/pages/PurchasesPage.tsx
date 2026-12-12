import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Plus, Search, XCircle } from 'lucide-react'
import type { DocStatus, PurchaseDetail, PurchaseSummary } from '@shared/api'
import { Alert, Button, Card, Field, Input, Modal, PageHeader, Select } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'
import { dmy, formatPaise, formatQty, monthStart, today } from '@renderer/lib/format'
import { DateRange, StatusBadge } from './BillsPage'

export function PurchasesPage() {
  const [items, setItems] = useState<PurchaseSummary[]>([])
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [status, setStatus] = useState<DocStatus | ''>('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    unwrap(window.api.purchases.list({ search, from, to, status: status || undefined })).then(setItems, (e) => setError(e.message))
  }, [search, from, to, status])

  useEffect(() => {
    const t = setTimeout(load, 120)
    return () => clearTimeout(t)
  }, [load])

  const total = items.filter((p) => p.status === 'final').reduce((a, p) => a + p.totalPaise, 0)

  return (
    <>
      <PageHeader
        title="Purchases"
        description={`₹${formatPaise(total)} in this period`}
        actions={
          <Button asChild>
            <Link to="/purchases/new">
              <Plus /> New purchase
            </Link>
          </Button>
        }
      />
      {error && <Alert>{error}</Alert>}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
          <div className="relative min-w-60 flex-1">
            <Search className="absolute top-2.5 left-3 size-4 text-slate-400" />
            <Input className="pl-9" placeholder="Number, vendor or vendor bill no." value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
          <Select className="w-36" value={status} onChange={(e) => setStatus(e.target.value as DocStatus | '')}>
            <option value="">All</option>
            <option value="final">Final</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Number</th>
              <th className="px-4 py-2 font-medium">Date</th>
              <th className="px-4 py-2 font-medium">Vendor</th>
              <th className="px-4 py-2 font-medium">Vendor bill</th>
              <th className="px-4 py-2 text-right font-medium">Total (₹)</th>
              <th className="px-4 py-2 text-right font-medium">Unpaid (₹)</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No purchases in this period.
                </td>
              </tr>
            )}
            {items.map((p) => (
              <tr key={p.id} className="border-t border-slate-100 hover:bg-brand-50/50">
                <td className="px-4 py-2">
                  <Link to={`/purchases/${p.id}`} className="font-medium text-brand-700 hover:underline">
                    {p.number}
                  </Link>
                </td>
                <td className="px-4 py-2">{dmy(p.vendorBillDate)}</td>
                <td className="px-4 py-2">{p.vendorName}</td>
                <td className="px-4 py-2 text-slate-600">{p.vendorBillNo}</td>
                <td className="tabular px-4 py-2 text-right">{formatPaise(p.totalPaise)}</td>
                <td className="tabular px-4 py-2 text-right text-amber-700">
                  {p.status === 'final' && p.totalPaise > p.paidPaise ? formatPaise(p.totalPaise - p.paidPaise) : ''}
                </td>
                <td className="px-4 py-2">
                  <StatusBadge status={p.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}

export function PurchaseViewPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const [p, setP] = useState<PurchaseDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(params.get('new') ? 'Purchase saved. Stock has been added.' : null)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    unwrap(window.api.purchases.get(Number(id))).then(setP, (e) => setError(e.message))
  }, [id])

  async function cancel() {
    setBusy(true)
    setError(null)
    try {
      setP(await unwrap(window.api.purchases.cancel(Number(id), reason)))
      setCancelOpen(false)
      setInfo('Purchase cancelled. Its stock has been removed.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Link to="/purchases" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Purchases
      </Link>
      {p && (
        <PageHeader
          title={p.number ?? 'Purchase'}
          description={`${dmy(p.vendorBillDate)} · ${p.vendorName}${p.vendorBillNo ? ` · vendor bill ${p.vendorBillNo}` : ''}`}
          actions={
            p.status === 'final' && (
              <Button variant="outline" onClick={() => setCancelOpen(true)}>
                <XCircle /> Cancel purchase
              </Button>
            )
          }
        />
      )}
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      {info && (
        <div className="mb-4 flex items-center gap-3">
          <div className="flex-1">
            <Alert tone="good">{info}</Alert>
          </div>
          {params.get('new') && (
            <Button asChild>
              <Link to="/purchases/new">
                <Plus /> Next purchase
              </Link>
            </Button>
          )}
        </div>
      )}
      {p && (
        <Card>
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 text-sm">
            <span>{p.hasGst ? 'Vendor bill with GST' : 'Vendor bill without GST'}</span>
            <span>
              <StatusBadge status={p.status} />
              {p.cancelReason && <span className="ml-2 text-red-700">Reason: {p.cancelReason}</span>}
            </span>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">Item</th>
                <th className="px-5 py-2 text-right font-medium">Qty</th>
                <th className="px-5 py-2 text-right font-medium">Rate (₹)</th>
                <th className="px-5 py-2 text-right font-medium">GST (₹)</th>
                <th className="px-5 py-2 text-right font-medium">Cost to shop (₹)</th>
              </tr>
            </thead>
            <tbody>
              {p.lines.map((l) => (
                <tr key={l.id} className="border-t border-slate-100">
                  <td className="px-5 py-2">
                    <div className="font-medium">{l.productName}</div>
                    <div className="text-xs text-slate-500">
                      {l.partNo}
                      {l.serials.length ? ` · Serial ${l.serials.join(', ')}` : ''}
                    </div>
                  </td>
                  <td className="tabular px-5 py-2 text-right">
                    {formatQty(l.qtyMilli)} {l.unitName}
                  </td>
                  <td className="tabular px-5 py-2 text-right">{formatPaise(l.ratePaise)}</td>
                  <td className="tabular px-5 py-2 text-right">
                    {l.gstPaise ? `${formatPaise(l.gstPaise)} (${l.gstRateBp / 100}%)` : ''}
                  </td>
                  <td className="tabular px-5 py-2 text-right">{formatPaise(l.lineCostPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ml-auto w-80 space-y-1.5 border-t border-slate-200 px-5 py-4 text-sm">
            <Line k="Items" v={formatPaise(p.subtotalPaise)} />
            {!!p.gstPaise && <Line k="GST" v={formatPaise(p.gstPaise)} />}
            {!!p.otherChargesPaise && <Line k="Transport / other" v={formatPaise(p.otherChargesPaise)} />}
            {!!p.roundOffPaise && <Line k="Round off" v={formatPaise(p.roundOffPaise)} />}
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
              <span>Total</span>
              <span className="tabular">₹{formatPaise(p.totalPaise)}</span>
            </div>
            <Line k="Paid" v={formatPaise(p.paidPaise)} />
          </div>
        </Card>
      )}
      <Modal
        open={cancelOpen}
        title={`Cancel ${p?.number ?? 'purchase'}?`}
        onClose={() => setCancelOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep
            </Button>
            <Button variant="destructive" onClick={cancel} disabled={busy || reason.trim().length < 3}>
              Cancel purchase
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">
          Use this only for a purchase entered by mistake. Its items are removed from stock, so it works only while they are still
          in the shop.
        </p>
        <Field label="Reason *">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
      </Modal>
    </>
  )
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-500">{k}</span>
      <span className="tabular">{v}</span>
    </div>
  )
}
