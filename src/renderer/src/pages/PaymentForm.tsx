import { useEffect, useState } from 'react'
import type { PartyDto, PaymentDto, PaymentMode } from '@shared/api'
import { Alert, Button, Field, Input, Modal, Select } from '@renderer/components/ui'
import { PartyPicker } from '@renderer/components/pickers'
import { unwrap } from '@renderer/lib/utils'
import { formatPaise, paiseInput, today, tryPaise } from '@renderer/lib/format'

/** Receive money from a customer or pay a vendor. */
export function PaymentForm({
  type,
  party,
  open,
  onClose,
  onSaved
}: {
  type: 'customer' | 'vendor'
  party: PartyDto | null
  open: boolean
  onClose: () => void
  onSaved: (p: PaymentDto) => void
}) {
  const [who, setWho] = useState<PartyDto | null>(party)
  const [amount, setAmount] = useState('')
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setWho(party)
    setAmount(party && party.balancePaise > 0 ? paiseInput(party.balancePaise) : '')
    setMode('cash')
    setReference('')
    setDate(today())
    setNotes('')
    setError(null)
  }, [open, party])

  async function save() {
    if (!who) return setError(type === 'customer' ? 'Choose a customer' : 'Choose a vendor')
    const paise = tryPaise(amount)
    if (!paise || paise <= 0) return setError('Enter the amount')
    setSaving(true)
    setError(null)
    try {
      const p = await unwrap(
        window.api.payments.record({ partyType: type, partyId: who.id, amountPaise: paise, mode, reference, paymentDate: date, notes })
      )
      onSaved(p)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title={type === 'customer' ? 'Receive payment' : 'Pay vendor'}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : type === 'customer' ? 'Save receipt' : 'Save payment'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={type === 'customer' ? 'Customer' : 'Vendor'} className="col-span-2">
          {party ? <Input value={party.name} disabled /> : <PartyPicker type={type} value={who} onChange={setWho} autoFocus />}
        </Field>
        {who && who.balancePaise !== 0 && (
          <p className="col-span-2 -mt-2 text-sm text-slate-600">
            {who.balancePaise > 0
              ? `${type === 'customer' ? 'Due from customer' : 'To pay vendor'}: ₹${formatPaise(who.balancePaise)}`
              : `Advance: ₹${formatPaise(-who.balancePaise)}`}
          </p>
        )}
        <Field label="Amount (₹)">
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus={!!party} />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Mode">
          <Select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="bank">Bank transfer / cheque</option>
          </Select>
        </Field>
        <Field label="Reference (UPI / cheque no.)">
          <Input value={reference} onChange={(e) => setReference(e.target.value)} />
        </Field>
        <Field label="Note" className="col-span-2">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <p className="col-span-2 text-xs text-slate-500">The payment settles the oldest unpaid bills first. Any extra stays as an advance.</p>
        {error && (
          <div className="col-span-2">
            <Alert>{error}</Alert>
          </div>
        )}
      </div>
    </Modal>
  )
}
