import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Wallet } from 'lucide-react'
import type { PartyLedger } from '@shared/api'
import { Alert, Badge, Button, Card, PageHeader } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'
import { dmy, formatPaise } from '@renderer/lib/format'
import { BalanceText, PartyForm, partyApi } from './PartiesPage'
import { PaymentForm } from './PaymentForm'

export function PartyLedgerPage({ type }: { type: 'customer' | 'vendor' }) {
  const { id } = useParams()
  const [data, setData] = useState<PartyLedger | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(() => {
    unwrap(partyApi(type).ledger(Number(id))).then(setData, (e) => setError(e.message))
  }, [type, id])
  useEffect(load, [load])

  async function toggleActive() {
    if (!data) return
    try {
      await unwrap(partyApi(type).setActive(data.party.id, !data.party.isActive))
      load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const p = data?.party
  const docLink = (kind: string, docId: number | null) =>
    kind === 'sale' ? `/sales/${docId}` : kind === 'purchase' ? `/purchases/${docId}` : null

  return (
    <>
      <Link to={`/${type}s`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> {type === 'customer' ? 'Customers' : 'Vendors'}
      </Link>
      {error && <Alert>{error}</Alert>}
      {p && data && (
        <>
          <PageHeader
            title={p.name}
            description={[p.phone, p.address, p.gstin && `GSTIN ${p.gstin}`].filter(Boolean).join(' · ') || undefined}
            actions={
              <>
                <Button variant="outline" onClick={() => setEditOpen(true)}>
                  <Pencil /> Edit
                </Button>
                {!p.isWalkIn && (
                  <Button variant="outline" onClick={toggleActive}>
                    {p.isActive ? 'Make inactive' : 'Make active'}
                  </Button>
                )}
                <Button onClick={() => setPayOpen(true)}>
                  <Wallet /> {type === 'customer' ? 'Receive payment' : 'Pay vendor'}
                </Button>
              </>
            }
          />
          {message && (
            <div className="mb-4">
              <Alert tone="good">{message}</Alert>
            </div>
          )}
          <Card className="mb-5 flex items-center justify-between px-5 py-4">
            <div className="text-sm text-slate-500">
              Balance {!p.isActive && <Badge className="ml-2">inactive</Badge>}
            </div>
            <div className="text-lg">
              <BalanceText type={type} paise={p.balancePaise} />
            </div>
          </Card>
          <Card>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Number</th>
                  <th className="px-4 py-2 font-medium">Details</th>
                  <th className="px-4 py-2 text-right font-medium">{type === 'customer' ? 'Bill (₹)' : 'Purchase (₹)'}</th>
                  <th className="px-4 py-2 text-right font-medium">Paid (₹)</th>
                  <th className="px-4 py-2 text-right font-medium">Balance (₹)</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No transactions yet.
                    </td>
                  </tr>
                )}
                {data.entries.map((e, i) => {
                  const link = docLink(e.kind, e.docId)
                  return (
                    <tr key={i} className={`border-t border-slate-100 ${e.status === 'cancelled' ? 'text-slate-400 line-through' : ''}`}>
                      <td className="px-4 py-2">{dmy(e.date)}</td>
                      <td className="px-4 py-2">
                        {link ? (
                          <Link to={link} className="text-brand-700 hover:underline">
                            {e.number}
                          </Link>
                        ) : (
                          e.number
                        )}
                      </td>
                      <td className="px-4 py-2">{e.description}</td>
                      <td className="tabular px-4 py-2 text-right">{e.chargePaise ? formatPaise(e.chargePaise) : ''}</td>
                      <td className="tabular px-4 py-2 text-right">{e.paidPaise ? formatPaise(e.paidPaise) : ''}</td>
                      <td className="tabular px-4 py-2 text-right font-medium">{formatPaise(e.balancePaise)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Card>
          <PartyForm
            type={type}
            party={p}
            open={editOpen}
            onClose={() => setEditOpen(false)}
            onSaved={() => {
              setEditOpen(false)
              load()
            }}
          />
          <PaymentForm
            type={type}
            party={p}
            open={payOpen}
            onClose={() => setPayOpen(false)}
            onSaved={(pay) => {
              setPayOpen(false)
              setMessage(`Saved ${pay.number} for ₹${formatPaise(pay.amountPaise)}.`)
              load()
            }}
          />
        </>
      )}
    </>
  )
}
