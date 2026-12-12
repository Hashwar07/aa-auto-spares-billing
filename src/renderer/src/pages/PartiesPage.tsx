import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import type { PartyDto, PartyInput } from '@shared/api'
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Textarea } from '@renderer/components/ui'
import { unwrap } from '@renderer/lib/utils'
import { formatPaise, paiseInput, tryPaise } from '@renderer/lib/format'

type PartyType = 'customer' | 'vendor'

export function partyApi(type: PartyType) {
  return type === 'customer' ? window.api.customers : window.api.vendors
}

export function BalanceText({ type, paise }: { type: PartyType; paise: number }) {
  if (paise === 0) return <span className="text-slate-400">—</span>
  if (paise > 0)
    return (
      <span className="tabular font-medium text-amber-700">
        {type === 'customer' ? 'Due' : 'To pay'} ₹{formatPaise(paise)}
      </span>
    )
  return <span className="tabular font-medium text-emerald-700">Advance ₹{formatPaise(-paise)}</span>
}

/** Add or edit a customer or vendor. */
export function PartyForm({
  type,
  party,
  open,
  onClose,
  onSaved
}: {
  type: PartyType
  party: PartyDto | null
  open: boolean
  onClose: () => void
  onSaved: (p: PartyDto) => void
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [gstin, setGstin] = useState('')
  const [opening, setOpening] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(party?.name ?? '')
    setPhone(party?.phone ?? '')
    setAddress(party?.address ?? '')
    setGstin(party?.gstin ?? '')
    setOpening(party ? paiseInput(party.openingBalancePaise) : '')
    setError(null)
  }, [open, party])

  async function save() {
    const openingPaise = tryPaise(opening)
    if (openingPaise === null) return setError('Opening balance is not a valid amount')
    const input: PartyInput = { name, phone, address, gstin, openingBalancePaise: openingPaise }
    setSaving(true)
    setError(null)
    try {
      const api = partyApi(type)
      const saved = await unwrap(party ? api.update(party.id, input) : api.create(input))
      onSaved(saved)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const label = type === 'customer' ? 'customer' : 'vendor'
  return (
    <Modal
      open={open}
      title={party ? `Edit ${label}` : `Add ${label}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <form
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label="Name *" className="col-span-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Phone">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="GSTIN (if any)">
          <Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} maxLength={15} />
        </Field>
        <Field label="Address" className="col-span-2">
          <Textarea value={address} onChange={(e) => setAddress(e.target.value)} className="min-h-16" />
        </Field>
        <Field
          label="Opening balance (₹)"
          hint={
            type === 'customer'
              ? 'Amount this customer already owed before using the app. Use minus for an advance.'
              : 'Amount the shop already owed this vendor before using the app. Use minus for an advance.'
          }
          className="col-span-2"
        >
          <Input
            inputMode="decimal"
            value={opening}
            onChange={(e) => setOpening(e.target.value)}
            disabled={!!party?.isWalkIn}
          />
        </Field>
        {error && (
          <div className="col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  )
}

export function PartiesPage({ type }: { type: PartyType }) {
  const [items, setItems] = useState<PartyDto[]>([])
  const [search, setSearch] = useState('')
  const [inactive, setInactive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)

  const load = useCallback(() => {
    unwrap(partyApi(type).list(search, inactive)).then(setItems, (e) => setError(e.message))
  }, [type, search, inactive])

  useEffect(() => {
    const t = setTimeout(load, 120)
    return () => clearTimeout(t)
  }, [load])

  const total = items.reduce((a, p) => a + Math.max(p.balancePaise, 0), 0)
  const title = type === 'customer' ? 'Customers' : 'Vendors'

  return (
    <>
      <PageHeader
        title={title}
        description={
          type === 'customer'
            ? `Total due from customers: ₹${formatPaise(total)}`
            : `Total to pay vendors: ₹${formatPaise(total)}`
        }
        actions={
          <Button onClick={() => setFormOpen(true)}>
            <Plus /> Add {type}
          </Button>
        }
      />
      {error && <Alert>{error}</Alert>}
      <Card>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
          <div className="relative flex-1">
            <Search className="absolute top-2.5 left-3 size-4 text-slate-400" />
            <Input className="pl-9" placeholder="Search by name or phone" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> Show inactive
          </label>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Phone</th>
              <th className="px-4 py-2 font-medium">Address</th>
              <th className="px-4 py-2 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                  No {title.toLowerCase()} found.
                </td>
              </tr>
            )}
            {items.map((p) => (
              <tr key={p.id} className="border-t border-slate-100 hover:bg-brand-50/50">
                <td className="px-4 py-2">
                  <Link to={`/${type}s/${p.id}`} className="font-medium text-brand-700 hover:underline">
                    {p.name}
                  </Link>
                  {p.isWalkIn && <Badge className="ml-2">walk-in</Badge>}
                  {!p.isActive && <Badge className="ml-2">inactive</Badge>}
                </td>
                <td className="px-4 py-2 text-slate-600">{p.phone}</td>
                <td className="max-w-xs truncate px-4 py-2 text-slate-600">{p.address}</td>
                <td className="px-4 py-2 text-right">
                  <BalanceText type={type} paise={p.balancePaise} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <PartyForm
        type={type}
        party={null}
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false)
          load()
        }}
      />
    </>
  )
}
