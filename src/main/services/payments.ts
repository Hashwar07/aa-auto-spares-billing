/**
 * Money in (from customers) and money out (to vendors).
 * A payment settles the oldest unpaid amounts first: the opening balance, then
 * bills by date. Anything left over stays as an advance on the party's balance.
 */
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDb } from '../db/client'
import { payment, paymentAllocation, purchase, sale } from '../db/schema'
import { assertIsoDate } from '../core/financial-year'
import { takeNextNumber } from './numbering'
import { audit, raw, UserError, type Tx } from './common'
import type { PaymentDto, PaymentInput, PaymentListQuery, PaymentRecordInput } from '@shared/api'

export const paymentInputSchema = z.object({
  amountPaise: z.number().int().positive('Payment amount must be more than zero'),
  mode: z.enum(['cash', 'upi', 'bank']),
  reference: z.string().trim().max(80)
})

const recordSchema = paymentInputSchema.extend({
  partyType: z.enum(['customer', 'vendor']),
  partyId: z.number().int().positive(),
  paymentDate: z.string().refine((d) => {
    try {
      assertIsoDate(d)
      return true
    } catch {
      return false
    }
  }, 'Enter a valid date'),
  notes: z.string().trim().max(300)
})

interface Outstanding {
  docType: 'opening' | 'sale' | 'purchase'
  docId: number | null
  duePaise: number
}

/** Reads use the root connection; inside a transaction it sees the transaction's own writes. */
function outstanding(db: AppDb, partyType: 'customer' | 'vendor', partyId: number): Outstanding[] {
  const list: Outstanding[] = []
  if (partyType === 'customer') {
    const opening = raw(db)
      .prepare(
        `SELECT c.opening_balance_paise - COALESCE((SELECT SUM(pa.amount_paise) FROM payment_allocation pa
            JOIN payment p ON p.id = pa.payment_id
           WHERE pa.doc_type = 'opening' AND p.party_type = 'customer' AND p.party_id = c.id AND p.status = 'final'), 0) AS due
         FROM customer c WHERE c.id = ?`
      )
      .get(partyId) as { due: number } | undefined
    if (opening && opening.due > 0) list.push({ docType: 'opening', docId: null, duePaise: opening.due })
    const bills = raw(db)
      .prepare(
        `SELECT id, total_paise - paid_paise AS due FROM sale
          WHERE customer_id = ? AND status = 'final' AND total_paise > paid_paise ORDER BY bill_date, id`
      )
      .all(partyId) as { id: number; due: number }[]
    for (const b of bills) list.push({ docType: 'sale', docId: b.id, duePaise: b.due })
  } else {
    const opening = raw(db)
      .prepare(
        `SELECT v.opening_balance_paise - COALESCE((SELECT SUM(pa.amount_paise) FROM payment_allocation pa
            JOIN payment p ON p.id = pa.payment_id
           WHERE pa.doc_type = 'opening' AND p.party_type = 'vendor' AND p.party_id = v.id AND p.status = 'final'), 0) AS due
         FROM vendor v WHERE v.id = ?`
      )
      .get(partyId) as { due: number } | undefined
    if (opening && opening.due > 0) list.push({ docType: 'opening', docId: null, duePaise: opening.due })
    const bills = raw(db)
      .prepare(
        `SELECT id, total_paise - paid_paise AS due FROM purchase
          WHERE vendor_id = ? AND status = 'final' AND total_paise > paid_paise ORDER BY vendor_bill_date, id`
      )
      .all(partyId) as { id: number; due: number }[]
    for (const b of bills) list.push({ docType: 'purchase', docId: b.id, duePaise: b.due })
  }
  return list
}

function applyAllocation(tx: Tx, paymentId: number, target: Outstanding, amount: number): void {
  tx.insert(paymentAllocation).values({ paymentId, docType: target.docType, docId: target.docId, amountPaise: amount }).run()
  if (target.docType === 'sale' && target.docId) {
    tx.update(sale)
      .set({ paidPaise: sql`${sale.paidPaise} + ${amount}` })
      .where(eq(sale.id, target.docId))
      .run()
  }
  if (target.docType === 'purchase' && target.docId) {
    tx.update(purchase)
      .set({ paidPaise: sql`${purchase.paidPaise} + ${amount}` })
      .where(eq(purchase.id, target.docId))
      .run()
  }
}

/**
 * Record a payment inside an existing transaction.
 * `firstTo` settles that bill first (money taken with the bill itself).
 */
export function recordPaymentTx(
  db: AppDb,
  tx: Tx,
  partyType: 'customer' | 'vendor',
  partyId: number,
  pay: PaymentInput,
  paymentDate: string,
  notes: string,
  firstTo?: { docType: 'sale' | 'purchase'; docId: number; duePaise: number }
): number {
  const p = paymentInputSchema.parse(pay)
  const direction = partyType === 'customer' ? 'in' : 'out'
  const number = takeNextNumber(tx, direction === 'in' ? 'RCT' : 'PAY', paymentDate)
  const row = tx
    .insert(payment)
    .values({
      number,
      direction,
      partyType,
      partyId,
      mode: p.mode,
      amountPaise: p.amountPaise,
      reference: p.reference,
      paymentDate,
      notes
    })
    .returning({ id: payment.id })
    .get()

  let left = p.amountPaise
  const targets = firstTo ? [firstTo, ...outstanding(db, partyType, partyId).filter((o) => o.docId !== firstTo.docId)] : outstanding(db, partyType, partyId)
  for (const t of targets) {
    if (left <= 0) break
    const amount = Math.min(left, t.duePaise)
    if (amount <= 0) continue
    applyAllocation(tx, row.id, t, amount)
    left -= amount
  }
  audit(tx, 'payment_record', 'payment', row.id, { number, partyType, partyId, amountPaise: p.amountPaise, advancePaise: left })
  return row.id
}

export function recordPayment(db: AppDb, input: PaymentRecordInput): PaymentDto {
  const p = recordSchema.parse(input)
  const table = p.partyType === 'customer' ? 'customer' : 'vendor'
  const party = raw(db).prepare(`SELECT id, is_active FROM ${table} WHERE id = ?`).get(p.partyId) as
    | { id: number; is_active: number }
    | undefined
  if (!party) throw new UserError('Party not found')
  const id = db.transaction((tx) =>
    recordPaymentTx(db, tx, p.partyType, p.partyId, { amountPaise: p.amountPaise, mode: p.mode, reference: p.reference }, p.paymentDate, p.notes)
  )
  return getPayment(db, id)
}

const PAYMENT_SELECT = `
  SELECT p.id, p.number, p.direction, p.party_type AS partyType, p.party_id AS partyId,
         CASE p.party_type WHEN 'customer' THEN c.name ELSE v.name END AS partyName,
         p.mode, p.amount_paise AS amountPaise, p.reference, p.payment_date AS paymentDate, p.notes, p.status
    FROM payment p
    LEFT JOIN customer c ON p.party_type = 'customer' AND c.id = p.party_id
    LEFT JOIN vendor v ON p.party_type = 'vendor' AND v.id = p.party_id`

export function getPayment(db: AppDb, id: number): PaymentDto {
  const row = raw(db).prepare(`${PAYMENT_SELECT} WHERE p.id = ?`).get(id) as PaymentDto | undefined
  if (!row) throw new UserError('Payment not found')
  return row
}

export function listPayments(db: AppDb, q: PaymentListQuery = {}): PaymentDto[] {
  const where: string[] = []
  const params: Record<string, unknown> = {}
  if (q.from) {
    where.push('p.payment_date >= @from')
    params.from = q.from
  }
  if (q.to) {
    where.push('p.payment_date <= @to')
    params.to = q.to
  }
  if (q.partyType) {
    where.push('p.party_type = @pt')
    params.pt = q.partyType
  }
  return raw(db)
    .prepare(`${PAYMENT_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.payment_date DESC, p.id DESC LIMIT 1000`)
    .all(params) as PaymentDto[]
}
