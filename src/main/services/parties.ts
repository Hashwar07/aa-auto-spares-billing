/**
 * Customers and vendors, their balances and ledgers.
 *
 * Customer balance = opening + final bills − payments received   (what they owe the shop)
 * Vendor balance   = opening + final purchases − payments made   (what the shop owes them)
 * A negative balance is an advance.
 */
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDb } from '../db/client'
import { customer, vendor } from '../db/schema'
import { audit, raw, UserError } from './common'
import type { LedgerEntry, PartyDto, PartyInput, PartyLedger } from '@shared/api'

export type PartyType = 'customer' | 'vendor'

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

export const partySchema = z.object({
  name: z.string().trim().min(1, 'Enter the name').max(100),
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === '' || /^[+\d][\d\s-]{5,}$/.test(v), 'Phone number looks wrong'),
  address: z.string().trim().max(300),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === '' || GSTIN_RE.test(v), 'GSTIN format looks wrong (15 characters)'),
  openingBalancePaise: z.number().int()
})

const BALANCE_SQL: Record<PartyType, string> = {
  customer: `
    SELECT c.id, c.name, c.phone, c.address, c.gstin,
           c.opening_balance_paise AS openingBalancePaise,
           c.is_walk_in AS isWalkIn, c.is_active AS isActive,
           c.opening_balance_paise
             + COALESCE((SELECT SUM(total_paise) FROM sale s WHERE s.customer_id = c.id AND s.status = 'final'), 0)
             - COALESCE((SELECT SUM(amount_paise) FROM payment p
                         WHERE p.party_type = 'customer' AND p.party_id = c.id AND p.direction = 'in' AND p.status = 'final'), 0)
             AS balancePaise
    FROM customer c`,
  vendor: `
    SELECT v.id, v.name, v.phone, v.address, v.gstin,
           v.opening_balance_paise AS openingBalancePaise,
           0 AS isWalkIn, v.is_active AS isActive,
           v.opening_balance_paise
             + COALESCE((SELECT SUM(total_paise) FROM purchase pu WHERE pu.vendor_id = v.id AND pu.status = 'final'), 0)
             - COALESCE((SELECT SUM(amount_paise) FROM payment p
                         WHERE p.party_type = 'vendor' AND p.party_id = v.id AND p.direction = 'out' AND p.status = 'final'), 0)
             AS balancePaise
    FROM vendor v`
}

type RawParty = Omit<PartyDto, 'isWalkIn' | 'isActive'> & { isWalkIn: number; isActive: number }

function toDto(r: RawParty): PartyDto {
  return { ...r, isWalkIn: !!r.isWalkIn, isActive: !!r.isActive }
}

export function listParties(db: AppDb, type: PartyType, search = '', includeInactive = false): PartyDto[] {
  const alias = type === 'customer' ? 'c' : 'v'
  const where: string[] = []
  const params: Record<string, unknown> = {}
  if (!includeInactive) where.push(`${alias}.is_active = 1`)
  const s = search.trim()
  if (s) {
    where.push(`(${alias}.name LIKE @q ESCAPE '\\' OR ${alias}.phone LIKE @q ESCAPE '\\')`)
    params.q = `%${s.replace(/[%_\\]/g, (c) => '\\' + c)}%`
  }
  const order = type === 'customer' ? `c.is_walk_in DESC, c.name COLLATE NOCASE` : `v.name COLLATE NOCASE`
  const sql = `${BALANCE_SQL[type]} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`
  return (raw(db).prepare(sql).all(params) as RawParty[]).map(toDto)
}

export function getParty(db: AppDb, type: PartyType, id: number): PartyDto {
  const alias = type === 'customer' ? 'c' : 'v'
  const row = raw(db).prepare(`${BALANCE_SQL[type]} WHERE ${alias}.id = ?`).get(id) as RawParty | undefined
  if (!row) throw new UserError(type === 'customer' ? 'Customer not found' : 'Vendor not found')
  return toDto(row)
}

function assertNoDuplicate(db: AppDb, type: PartyType, input: PartyInput, exceptId?: number): void {
  if (!input.phone) return
  const table = type === 'customer' ? 'customer' : 'vendor'
  const dup = raw(db)
    .prepare(`SELECT id, name FROM ${table} WHERE phone = ? AND id != ?`)
    .get(input.phone, exceptId ?? -1) as { id: number; name: string } | undefined
  if (dup) throw new UserError(`Phone ${input.phone} is already used by "${dup.name}"`)
}

export function createParty(db: AppDb, type: PartyType, rawInput: PartyInput): PartyDto {
  const input = partySchema.parse(rawInput)
  assertNoDuplicate(db, type, input)
  const table = type === 'customer' ? customer : vendor
  const id = db.transaction((tx) => {
    const row = tx.insert(table).values(input).returning({ id: table.id }).get()
    audit(tx, `${type}_create`, type, row.id)
    return row.id
  })
  return getParty(db, type, id)
}

export function updateParty(db: AppDb, type: PartyType, id: number, rawInput: PartyInput): PartyDto {
  const input = partySchema.parse(rawInput)
  const before = getParty(db, type, id)
  if (before.isWalkIn) {
    if (input.openingBalancePaise !== 0) throw new UserError('Cash customer cannot have an opening balance')
  }
  assertNoDuplicate(db, type, input, id)
  const table = type === 'customer' ? customer : vendor
  db.transaction((tx) => {
    tx.update(table)
      .set({ ...input, updatedAt: new Date().toISOString() })
      .where(eq(table.id, id))
      .run()
    audit(tx, `${type}_update`, type, id, { before, after: input })
  })
  return getParty(db, type, id)
}

export function setPartyActive(db: AppDb, type: PartyType, id: number, active: boolean): PartyDto {
  const p = getParty(db, type, id)
  if (p.isWalkIn && !active) throw new UserError('Cash customer cannot be made inactive')
  const table = type === 'customer' ? customer : vendor
  db.transaction((tx) => {
    tx.update(table).set({ isActive: active }).where(eq(table.id, id)).run()
    audit(tx, active ? `${type}_activate` : `${type}_deactivate`, type, id)
  })
  return getParty(db, type, id)
}

export function partyLedger(db: AppDb, type: PartyType, id: number): PartyLedger {
  const party = getParty(db, type, id)
  type Row = { date: string; kind: LedgerEntry['kind']; docId: number; number: string | null; description: string; status: string; amount: number; seq: string }
  const docSql =
    type === 'customer'
      ? `SELECT bill_date AS date, 'sale' AS kind, id AS docId, number, 'Bill' AS description, status, total_paise AS amount,
                COALESCE(finalized_at, created_at) AS seq
           FROM sale WHERE customer_id = @id AND status IN ('final', 'cancelled')`
      : `SELECT vendor_bill_date AS date, 'purchase' AS kind, id AS docId, number,
                'Purchase' || CASE WHEN vendor_bill_no != '' THEN ' (vendor bill ' || vendor_bill_no || ')' ELSE '' END AS description,
                status, total_paise AS amount, COALESCE(finalized_at, created_at) AS seq
           FROM purchase WHERE vendor_id = @id AND status IN ('final', 'cancelled')`
  const paySql = `SELECT payment_date AS date, 'payment' AS kind, id AS docId, number,
                         'Payment (' || upper(mode) || CASE WHEN reference != '' THEN ', ' || reference ELSE '' END || ')' AS description,
                         status, amount_paise AS amount, created_at AS seq
                    FROM payment WHERE party_type = @type AND party_id = @id`
  const rows = raw(db)
    .prepare(`SELECT * FROM (${docSql} UNION ALL ${paySql}) ORDER BY date, seq, CASE kind WHEN 'payment' THEN 1 ELSE 0 END, docId`)
    .all({ id, type }) as Row[]

  const entries: LedgerEntry[] = []
  let balance = party.openingBalancePaise
  if (party.openingBalancePaise !== 0) {
    entries.push({
      date: '',
      kind: 'opening',
      docId: null,
      number: null,
      description: 'Opening balance',
      status: 'final',
      chargePaise: Math.max(party.openingBalancePaise, 0),
      paidPaise: Math.max(-party.openingBalancePaise, 0),
      balancePaise: balance
    })
  }
  for (const r of rows) {
    const active = r.status === 'final'
    const charge = r.kind === 'payment' ? 0 : r.amount
    const paid = r.kind === 'payment' ? r.amount : 0
    if (active) balance += charge - paid
    entries.push({
      date: r.date,
      kind: r.kind,
      docId: r.docId,
      number: r.number,
      description: active ? r.description : `${r.description} (cancelled)`,
      status: active ? 'final' : 'cancelled',
      chargePaise: charge,
      paidPaise: paid,
      balancePaise: balance
    })
  }
  return { party, entries }
}

export function walkInCustomerId(db: AppDb): number {
  const row = raw(db).prepare(`SELECT id FROM customer WHERE is_walk_in = 1 ORDER BY id LIMIT 1`).get() as
    | { id: number }
    | undefined
  if (!row) throw new Error('Cash customer missing')
  return row.id
}
