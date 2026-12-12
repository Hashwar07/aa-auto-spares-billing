import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, FileDown, FolderOpen, Pencil, Plus, Printer, Trash2, XCircle } from 'lucide-react'
import type { SaleDetail } from '@shared/api'
import { amountInWords } from '@shared/words'
import { Alert, Button, Card, Field, Input, Modal, PageHeader } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'
import { dmy, formatPaise, formatQty } from '@renderer/lib/format'
import { StatusBadge } from './BillsPage'

export function BillViewPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [s, setS] = useState<SaleDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(params.get('new') ? 'Bill saved.' : null)
  const [pdfPath, setPdfPath] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState('')

  const load = useCallback(() => {
    unwrap(window.api.sales.get(Number(id))).then(setS, (e) => setError(e.message))
  }, [id])
  useEffect(load, [load])

  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError((e as Error).message)
      return undefined
    } finally {
      setBusy(false)
    }
  }

  async function print() {
    await run(() => unwrap(window.api.print.salePrint(Number(id))))
  }

  async function pdf() {
    const path = await run(() => unwrap(window.api.print.salePdf(Number(id))))
    if (path) {
      setPdfPath(path)
      setInfo(`PDF saved: ${path}`)
    }
  }

  async function cancelBill() {
    const r = await run(() => unwrap(window.api.sales.cancel(Number(id), reason)))
    if (r) {
      setCancelOpen(false)
      setS(r)
      setInfo('Bill cancelled. Stock has been returned.')
    }
  }

  async function deleteDraft() {
    const ok = await run(() => unwrap(window.api.sales.deleteDraft(Number(id))))
    if (ok) navigate('/sales')
  }

  const due = s ? s.totalPaise - s.paidPaise : 0

  return (
    <>
      <Link to="/sales" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Bills
      </Link>
      {s && (
        <PageHeader
          title={s.number ?? 'Draft bill'}
          description={`${dmy(s.billDate)} · ${s.customer.name}`}
          actions={
            s.status === 'draft' ? (
              <>
                <Button variant="outline" onClick={deleteDraft} disabled={busy}>
                  <Trash2 /> Delete draft
                </Button>
                <Button asChild>
                  <Link to={`/sales/${s.id}/edit`}>
                    <Pencil /> Continue editing
                  </Link>
                </Button>
              </>
            ) : (
              <>
                {s.status === 'final' && (
                  <Button variant="outline" onClick={() => setCancelOpen(true)} disabled={busy}>
                    <XCircle /> Cancel bill
                  </Button>
                )}
                <Button variant="outline" onClick={pdf} disabled={busy}>
                  <FileDown /> Save PDF
                </Button>
                <Button onClick={print} disabled={busy}>
                  <Printer /> Print
                </Button>
              </>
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
          {pdfPath && (
            <Button variant="outline" onClick={() => unwrap(window.api.print.showFile(pdfPath)).catch((e) => setError(e.message))}>
              <FolderOpen /> Show in folder
            </Button>
          )}
          {params.get('new') && (
            <Button asChild>
              <Link to="/sales/new">
                <Plus /> Next bill
              </Link>
            </Button>
          )}
        </div>
      )}
      {s && (
        <Card>
          <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <div className="text-xs text-slate-500 uppercase">Bill to</div>
              <div className="font-medium">{s.customer.name}</div>
              <div className="text-sm text-slate-500">{[s.customer.phone, s.customer.address].filter(Boolean).join(' · ')}</div>
            </div>
            <div className="text-right">
              <StatusBadge status={s.status} />
              {s.cancelReason && <div className="mt-1 text-sm text-red-700">Reason: {s.cancelReason}</div>}
            </div>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">#</th>
                <th className="px-5 py-2 font-medium">Item</th>
                <th className="px-5 py-2 text-right font-medium">Qty</th>
                <th className="px-5 py-2 text-right font-medium">Rate (₹)</th>
                <th className="px-5 py-2 text-right font-medium">Discount (₹)</th>
                <th className="px-5 py-2 text-right font-medium">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {s.lines.map((l, i) => (
                <tr key={l.id} className="border-t border-slate-100">
                  <td className="px-5 py-2 text-slate-500">{i + 1}</td>
                  <td className="px-5 py-2">
                    <div className="font-medium">{l.name}</div>
                    <div className="text-xs text-slate-500">
                      {l.partNo}
                      {l.serials.length ? ` · Serial ${l.serials.map((x) => x.serialNo).join(', ')}` : ''}
                    </div>
                  </td>
                  <td className="tabular px-5 py-2 text-right">
                    {formatQty(l.qtyMilli)} {l.unit}
                  </td>
                  <td className="tabular px-5 py-2 text-right">{formatPaise(l.ratePaise)}</td>
                  <td className="tabular px-5 py-2 text-right">{l.lineDiscountPaise ? formatPaise(l.lineDiscountPaise) : ''}</td>
                  <td className="tabular px-5 py-2 text-right">{formatPaise(l.grossPaise - l.lineDiscountPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex border-t border-slate-200">
            <div className="flex-1 px-5 py-4 text-sm">
              <div className="text-xs text-slate-500 uppercase">Amount in words</div>
              <div className="font-medium">{amountInWords(s.totalPaise)}</div>
              {s.notes && <div className="mt-2 text-slate-600">Note: {s.notes}</div>}
            </div>
            <div className="w-80 space-y-1.5 border-l border-slate-200 px-5 py-4 text-sm">
              <Row k="Items total" v={formatPaise(s.subtotalPaise - s.lineDiscountPaise)} />
              {!!s.billDiscountPaise && <Row k="Bill discount" v={'− ' + formatPaise(s.billDiscountPaise)} />}
              {!!s.roundOffPaise && (
                <Row k="Round off" v={(s.roundOffPaise > 0 ? '+ ' : '− ') + formatPaise(Math.abs(s.roundOffPaise))} />
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
                <span>Total</span>
                <span className="tabular">₹{formatPaise(s.totalPaise)}</span>
              </div>
              {s.status === 'final' && (
                <>
                  <Row k="Received" v={formatPaise(s.paidPaise)} />
                  {due > 0 && (
                    <div className="flex justify-between font-medium text-amber-700">
                      <span>Balance due</span>
                      <span className="tabular">₹{formatPaise(due)}</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </Card>
      )}
      <Modal
        open={cancelOpen}
        title={`Cancel ${s?.number ?? 'bill'}?`}
        onClose={() => setCancelOpen(false)}
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep bill
            </Button>
            <Button variant="destructive" onClick={cancelBill} disabled={busy || reason.trim().length < 3}>
              Cancel bill
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">
          The bill stays in the records marked as cancelled, and its number is not used again. Stock goes back. Any money received
          stays as the customer&apos;s advance.
        </p>
        <Field label="Reason *">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus placeholder="e.g. wrong item billed" />
        </Field>
      </Modal>
    </>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-slate-500">{k}</span>
      <span className="tabular">{v}</span>
    </div>
  )
}
