import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import type { DocStatus, SaleSummary } from '@shared/api'
import { Alert, Badge, Button, Card, Input, PageHeader, Select } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'
import { dmy, formatPaise, monthStart, today } from '@renderer/lib/format'

export function StatusBadge({ status }: { status: DocStatus }) {
  if (status === 'final') return <Badge tone="good">final</Badge>
  if (status === 'draft') return <Badge tone="warn">draft</Badge>
  return <Badge tone="bad">cancelled</Badge>
}

export function DateRange({
  from,
  to,
  setFrom,
  setTo
}: {
  from: string
  to: string
  setFrom: (s: string) => void
  setTo: (s: string) => void
}) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500">
      <Input type="date" className="w-40" value={from} onChange={(e) => setFrom(e.target.value)} />
      to
      <Input type="date" className="w-40" value={to} onChange={(e) => setTo(e.target.value)} />
    </div>
  )
}

export function BillsPage() {
  const [items, setItems] = useState<SaleSummary[]>([])
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [status, setStatus] = useState<DocStatus | ''>('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    unwrap(window.api.sales.list({ search, from, to, status: status || undefined })).then(setItems, (e) => setError(e.message))
  }, [search, from, to, status])

  useEffect(() => {
    const t = setTimeout(load, 120)
    return () => clearTimeout(t)
  }, [load])

  const finals = items.filter((s) => s.status === 'final')
  const total = finals.reduce((a, s) => a + s.totalPaise, 0)
  const due = finals.reduce((a, s) => a + Math.max(s.totalPaise - s.paidPaise, 0), 0)

  return (
    <>
      <PageHeader
        title="Bills"
        description={`${finals.length} bills · ₹${formatPaise(total)}${due ? ` · ₹${formatPaise(due)} on credit` : ''}`}
        actions={
          <Button asChild>
            <Link to="/sales/new">
              <Plus /> New bill (F2)
            </Link>
          </Button>
        }
      />
      {error && <Alert>{error}</Alert>}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
          <div className="relative min-w-60 flex-1">
            <Search className="absolute top-2.5 left-3 size-4 text-slate-400" />
            <Input className="pl-9" placeholder="Bill number, customer or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
          <Select className="w-36" value={status} onChange={(e) => setStatus(e.target.value as DocStatus | '')}>
            <option value="">All</option>
            <option value="final">Final</option>
            <option value="draft">Drafts</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Bill no.</th>
              <th className="px-4 py-2 font-medium">Date</th>
              <th className="px-4 py-2 font-medium">Customer</th>
              <th className="px-4 py-2 text-right font-medium">Total (₹)</th>
              <th className="px-4 py-2 text-right font-medium">Due (₹)</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  No bills in this period.
                </td>
              </tr>
            )}
            {items.map((s) => (
              <tr key={s.id} className="border-t border-slate-100 hover:bg-brand-50/50">
                <td className="px-4 py-2">
                  <Link to={s.status === 'draft' ? `/sales/${s.id}/edit` : `/sales/${s.id}`} className="font-medium text-brand-700 hover:underline">
                    {s.number ?? 'Draft'}
                  </Link>
                </td>
                <td className="px-4 py-2">{dmy(s.billDate)}</td>
                <td className="px-4 py-2">{s.customerName}</td>
                <td className="tabular px-4 py-2 text-right">{formatPaise(s.totalPaise)}</td>
                <td className="tabular px-4 py-2 text-right text-amber-700">
                  {s.status === 'final' && s.totalPaise > s.paidPaise ? formatPaise(s.totalPaise - s.paidPaise) : ''}
                </td>
                <td className="px-4 py-2">
                  <StatusBadge status={s.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  )
}
