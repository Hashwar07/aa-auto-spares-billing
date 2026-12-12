/**
 * Purchase entry: a vendor's bill. Finalizing adds stock, updates average cost,
 * records serial numbers and any payment made — all in one transaction.
 */
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDb } from '../db/client'
import { purchase, purchaseLine, serialNumber } from '../db/schema'
import { calculatePurchaseLine } from '../core/costing'
import { assertIsoDate } from '../core/financial-year'
import { allocateProportionally } from '@shared/billing'
import { roundToRupee } from '@shared/money'
import { takeNextNumber } from './numbering'
import { getSettings } from './settings'
import { loadProduct, receiveStock, removeReceivedStock } from './stock'
import { paymentInputSchema, recordPaymentTx } from './payments'
import { audit, nowIso, raw, UserError } from './common'
import type { DocListQuery, PurchaseDetail, PurchaseInput, PurchaseLineDto, PurchaseSummary } from '@shared/api'

const isoDate = z.string().refine((d) => {
  try {
    assertIsoDate(d)
    return true
  } catch {
    return false
  }
}, 'Enter a valid date')

const purchaseSchema = z.object({
  idempotencyKey: z.string().min(8),
  vendorId: z.number().int().positive('Choose a vendor'),
  vendorBillNo: z.string().trim().max(40),
  vendorBillDate: isoDate,
  hasGst: z.boolean(),
  lines: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        qtyMilli: z.number().int().positive('Quantity must be more than zero'),
        ratePaise: z.number().int().min(0, 'Rate cannot be negative'),
        gstRateBp: z.number().int().min(0).max(10000),
        serials: z.array(z.string().trim())
      })
    )
    .min(1, 'Add at least one item'),
  otherChargesPaise: z.number().int().min(0),
  roundOff: z.boolean(),
  notes: z.string().trim().max(500),
  payment: paymentInputSchema.nullable()
})

export function createPurchase(db: AppDb, input: PurchaseInput): PurchaseDetail {
  const p = purchaseSchema.parse(input)

  // Rule 17: the same save arriving twice returns the first one.
  const existing = raw(db).prepare('SELECT id FROM purchase WHERE idempotency_key = ?').get(p.idempotencyKey) as
    | { id: number }
    | undefined
  if (existing) return getPurchase(db, existing.id)

  const vendorRow = raw(db).prepare('SELECT id, is_active FROM vendor WHERE id = ?').get(p.vendorId) as
    | { id: number; is_active: number }
    | undefined
  if (!vendorRow) throw new UserError('Vendor not found')
  if (!vendorRow.is_active) throw new UserError('This vendor is inactive')
  if (p.vendorBillNo) {
    const dup = raw(db)
      .prepare(`SELECT number FROM purchase WHERE vendor_id = ? AND lower(vendor_bill_no) = lower(?) AND status = 'final'`)
      .get(p.vendorId, p.vendorBillNo) as { number: string } | undefined
    if (dup) throw new UserError(`Vendor bill ${p.vendorBillNo} is already entered as ${dup.number}`)
  }

  const scheme = getSettings(db).gstScheme
  const lines = p.lines.map((l, i) => {
    const info = raw(db)
      .prepare(
        `SELECT p.name, p.is_active AS active, p.track_serial AS trackSerial, u.decimals_allowed AS decimals, u.name AS unit
           FROM product p JOIN unit u ON u.id = p.unit_id WHERE p.id = ?`
      )
      .get(l.productId) as { name: string; active: number; trackSerial: number; decimals: number; unit: string } | undefined
    if (!info) throw new UserError(`Line ${i + 1}: product not found`)
    if (!info.active) throw new UserError(`Line ${i + 1}: ${info.name} is inactive`)
    if (!info.decimals && l.qtyMilli % 1000 !== 0) throw new UserError(`Line ${i + 1}: quantity must be a whole number for ${info.unit}`)
    const serials = l.serials.filter((s) => s !== '')
    if (info.trackSerial) {
      const count = l.qtyMilli / 1000
      if (serials.length !== count) {
        throw new UserError(`Line ${i + 1}: ${info.name} needs ${count} serial number(s), ${serials.length} entered`)
      }
      const seen = new Set<string>()
      for (const s of serials) {
        const key = s.toUpperCase()
        if (seen.has(key)) throw new UserError(`Line ${i + 1}: serial ${s} is entered twice`)
        seen.add(key)
        const clash = raw(db)
          .prepare(`SELECT 1 FROM serial_number WHERE product_id = ? AND upper(serial_no) = ?`)
          .get(l.productId, key)
        if (clash) throw new UserError(`Line ${i + 1}: serial ${s} already exists for ${info.name}`)
      }
    } else if (serials.length) {
      throw new UserError(`Line ${i + 1}: ${info.name} does not track serial numbers`)
    }
    const gstRateBp = p.hasGst ? l.gstRateBp : 0
    return { ...l, gstRateBp, serials, name: info.name, calc: calculatePurchaseLine({ ...l, gstRateBp }, scheme) }
  })

  // Transport and other charges are part of the cost of the goods (spread by value).
  const shares = allocateProportionally(
    p.otherChargesPaise,
    lines.map((l) => l.calc.lineCostPaise)
  )
  const subtotalPaise = lines.reduce((a, l) => a + l.calc.taxablePaise, 0)
  const gstPaise = lines.reduce((a, l) => a + l.calc.gstPaise, 0)
  const before = subtotalPaise + gstPaise + p.otherChargesPaise
  const { totalPaise, roundOffPaise } = p.roundOff ? roundToRupee(before) : { totalPaise: before, roundOffPaise: 0 }
  if (p.payment && p.payment.amountPaise > totalPaise) throw new UserError('Amount paid is more than the purchase total')

  const id = db.transaction((tx) => {
    const number = takeNextNumber(tx, 'PUR', p.vendorBillDate)
    const head = tx
      .insert(purchase)
      .values({
        number,
        idempotencyKey: p.idempotencyKey,
        vendorId: p.vendorId,
        vendorBillNo: p.vendorBillNo,
        vendorBillDate: p.vendorBillDate,
        hasGst: p.hasGst,
        subtotalPaise,
        gstPaise,
        otherChargesPaise: p.otherChargesPaise,
        roundOffPaise,
        totalPaise,
        status: 'final',
        notes: p.notes,
        finalizedAt: nowIso()
      })
      .returning({ id: purchase.id })
      .get()

    lines.forEach((l, i) => {
      const lineCostPaise = l.calc.lineCostPaise + shares[i]
      const pl = tx
        .insert(purchaseLine)
        .values({
          purchaseId: head.id,
          productId: l.productId,
          qtyMilli: l.qtyMilli,
          ratePaise: l.ratePaise,
          taxablePaise: l.calc.taxablePaise,
          gstRateBp: l.gstRateBp,
          gstPaise: l.calc.gstPaise,
          lineCostPaise
        })
        .returning({ id: purchaseLine.id })
        .get()
      const prod = loadProduct(tx, l.productId)
      receiveStock(tx, prod, l.qtyMilli, lineCostPaise, 'purchase', head.id, p.vendorBillDate)
      raw(db).prepare('UPDATE product SET purchase_price_paise = ? WHERE id = ?').run(l.ratePaise, l.productId)
      for (const s of l.serials) {
        tx.insert(serialNumber).values({ productId: l.productId, serialNo: s, purchaseLineId: pl.id, status: 'in_stock' }).run()
      }
    })

    if (p.payment) {
      recordPaymentTx(db, tx, 'vendor', p.vendorId, p.payment, p.vendorBillDate, `Paid with ${number}`, {
        docType: 'purchase',
        docId: head.id,
        duePaise: totalPaise
      })
    }
    audit(tx, 'purchase_finalize', 'purchase', head.id, { number, totalPaise })
    return head.id
  })
  return getPurchase(db, id)
}

/** Cancel a purchase entered by mistake. Only possible while its stock is still in the shop. */
export function cancelPurchase(db: AppDb, id: number, reason: string): PurchaseDetail {
  const why = reason.trim()
  if (why.length < 3) throw new UserError('Enter a reason for cancelling')
  const doc = getPurchase(db, id)
  if (doc.status !== 'final') throw new UserError('Only a final purchase can be cancelled')
  const returned = raw(db)
    .prepare(`SELECT COUNT(*) AS n FROM purchase_return WHERE purchase_id = ? AND status = 'final'`)
    .get(id) as { n: number }
  if (returned.n) throw new UserError('This purchase has returns; it cannot be cancelled')

  db.transaction((tx) => {
    for (const l of doc.lines) {
      const prod = loadProduct(tx, l.productId)
      if (l.serials.length) {
        const sold = raw(db)
          .prepare(`SELECT serial_no FROM serial_number WHERE purchase_line_id = ? AND status != 'in_stock'`)
          .all(l.id) as { serial_no: string }[]
        if (sold.length) throw new UserError(`Serial ${sold[0].serial_no} from this purchase is already sold`)
        raw(db).prepare(`UPDATE serial_number SET status = 'returned_to_vendor' WHERE purchase_line_id = ?`).run(l.id)
      }
      removeReceivedStock(tx, prod, l.qtyMilli, l.lineCostPaise, 'purchase_cancel', id, doc.vendorBillDate, why)
    }
    tx.update(purchase)
      .set({ status: 'cancelled', cancelReason: why, updatedAt: new Date().toISOString() })
      .where(eq(purchase.id, id))
      .run()
    audit(tx, 'purchase_cancel', 'purchase', id, { reason: why })
  })
  return getPurchase(db, id)
}

const SUMMARY_SELECT = `
  SELECT pu.id, pu.number, pu.vendor_id AS vendorId, v.name AS vendorName, pu.vendor_bill_no AS vendorBillNo,
         pu.vendor_bill_date AS vendorBillDate, pu.total_paise AS totalPaise, pu.paid_paise AS paidPaise, pu.status
    FROM purchase pu JOIN vendor v ON v.id = pu.vendor_id`

export function listPurchases(db: AppDb, q: DocListQuery = {}): PurchaseSummary[] {
  const where: string[] = []
  const params: Record<string, unknown> = {}
  if (q.search?.trim()) {
    where.push(`(pu.number LIKE @q OR v.name LIKE @q OR pu.vendor_bill_no LIKE @q)`)
    params.q = `%${q.search.trim()}%`
  }
  if (q.from) {
    where.push('pu.vendor_bill_date >= @from')
    params.from = q.from
  }
  if (q.to) {
    where.push('pu.vendor_bill_date <= @to')
    params.to = q.to
  }
  if (q.status) {
    where.push('pu.status = @status')
    params.status = q.status
  }
  return raw(db)
    .prepare(`${SUMMARY_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY pu.vendor_bill_date DESC, pu.id DESC LIMIT 1000`)
    .all(params) as PurchaseSummary[]
}

export function getPurchase(db: AppDb, id: number): PurchaseDetail {
  const head = raw(db)
    .prepare(
      `${SUMMARY_SELECT.replace('SELECT pu.id', `SELECT pu.has_gst AS hasGst, pu.subtotal_paise AS subtotalPaise, pu.gst_paise AS gstPaise,
         pu.other_charges_paise AS otherChargesPaise, pu.round_off_paise AS roundOffPaise, pu.notes, pu.cancel_reason AS cancelReason, pu.id`)}
       WHERE pu.id = ?`
    )
    .get(id) as (Omit<PurchaseDetail, 'lines' | 'hasGst'> & { hasGst: number }) | undefined
  if (!head) throw new UserError('Purchase not found')
  const lines = raw(db)
    .prepare(
      `SELECT pl.id, pl.product_id AS productId, p.name AS productName, p.part_no AS partNo, u.name AS unitName,
              pl.qty_milli AS qtyMilli, pl.rate_paise AS ratePaise, pl.taxable_paise AS taxablePaise,
              pl.gst_rate_bp AS gstRateBp, pl.gst_paise AS gstPaise, pl.line_cost_paise AS lineCostPaise,
              (SELECT group_concat(serial_no, char(10)) FROM serial_number s WHERE s.purchase_line_id = pl.id) AS serialList
         FROM purchase_line pl JOIN product p ON p.id = pl.product_id JOIN unit u ON u.id = p.unit_id
        WHERE pl.purchase_id = ? ORDER BY pl.id`
    )
    .all(id) as (Omit<PurchaseLineDto, 'serials'> & { serialList: string | null })[]
  return {
    ...head,
    hasGst: !!head.hasGst,
    lines: lines.map(({ serialList, ...l }) => ({ ...l, serials: serialList ? serialList.split('\n') : [] }))
  }
}
