import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import type { PaymentDto } from '@shared/api'
import { Alert, Button, Card, PageHeader, Select } from '@renderer/components/ui'
import { cn, unwrap } from '@renderer/lib/utils'
import { MODE_LABEL, dmy, formatPaise, monthStart, today } from '@renderer/lib/format'
import { DateRange } from './BillsPage'
import { PaymentForm } from './PaymentForm'

export function PaymentsPage() {
  const [items, setItems] = useState<PaymentDto[]>([])
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [partyType, setPartyType] = useState<'' | 'customer' | 'vendor'>('')
  const [form, setForm] = useState<'customer' | 'vendor' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(() => {
    unwrap(window.api.payments.list({ from, to, partyType: partyType || undefined })).then(setItems, (e) => setError(e.message))
  }, [from, to, partyType])
  useEffect(load, [load])

  const inTotal = items.filter((p) => p.direction === 'in' && p.status === 'final').reduce((a, p) => a + p.amountPaise, 0)
  const outTotal = items.filter((p) => p.direction === 'out' && p.status === 'final').reduce((a, p) => a + p.amountPaise, 0)

  return (
    <>
      <PageHeader
        title="Payments"
        description={`Received ₹${formatPaise(inTotal)} · Paid ₹${formatPaise(outTotal)}`}
        actions={
          <>
            <Button variant="outline" onClick={() => setForm('vendor')}>
              <ArrowUpRight /> Pay vendor
            </Button>
            <Button onClick={() => setForm('customer')}>
              <ArrowDownLeft /> Receive payment
            </Button>
          </>
        }
      />
      {error && <Alert>{error}</Alert>}
      {message && (
        <div className="mb-4">
          <Alert tone="good">{message}</Alert>
        </div>
      )}
      <Card>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
          <Select className="w-44" value={partyType} onChange={(e) => setPartyType(e.target.value as '' | 'customer' | 'vendor')}>
            <option value="">All payments</option>
            <option value="customer">From customers</option>
            <option value="vendor">To vendors</option>
          </Select>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Number</th>
              <th className="px-4 py-2 font-medium">Date</th>
              <th className="px-4 py-2 font-medium">Party</th>
              <th className="px-4 py-2 font-medium">Mode</th>
              <th className="px-4 py-2 font-medium">Reference / note</th>
              <th className="px-4 py-2 text-right font-medium">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  No payments in this period.
                </td>
              </tr>
            )}
            {items.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="px-4 py-2 font-medium">{p.number}</td>
                <td className="px-4 py-2">{dmy(p.paymentDate)}</td>
                <td className="px-4 py-2">
                  <Link to={`/${p.partyType}s/${p.partyId}`} className="text-brand-700 hover:underline">
                    {p.partyName}
                  </Link>
                </td>
                <td className="px-4 py-2">{MODE_LABEL[p.mode]}</td>
                <td className="px-4 py-2 text-slate-600">{[p.reference, p.notes].filter(Boolean).join(' · ')}</td>
                <td className={cn('tabular px-4 py-2 text-right font-medium', p.direction === 'in' ? 'text-emerald-700' : 'text-slate-900')}>
                  {p.direction === 'in' ? '+' : '−'} {formatPaise(p.amountPaise)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <PaymentForm
        type={form ?? 'customer'}
        party={null}
        open={!!form}
        onClose={() => setForm(null)}
        onSaved={(p) => {
          setForm(null)
          setMessage(`Saved ${p.number} for ₹${formatPaise(p.amountPaise)}.`)
          load()
        }}
      />
    </>
  )
}
