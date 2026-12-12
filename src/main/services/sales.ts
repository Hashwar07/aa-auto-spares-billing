/**
 * Sales: Bill of Supply (composition scheme).
 * A bill is saved as a Draft (editable, no stock change) or Finalized: it gets its
 * BOS number, stock goes out at average cost, serials are marked sold, and any
 * money taken is recorded — all in one transaction. Final bills are never edited.
 */
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDb } from '../db/client'
import { sale, saleLine, serialNumber } from '../db/schema'
import { calculateBill, type Discount } from '@shared/billing'
import { assertStockAvailable, costOfSale } from '../core/costing'
import { assertIsoDate } from '../core/financial-year'
import { takeNextNumber } from './numbering'
import { getSettings } from './settings'
import { loadProduct, moveStock, receiveStock } from './stock'
import { paymentInputSchema, recordPaymentTx } from './payments'
import { addMonths, audit, nowIso, raw, UserError, type Tx } from './common'
import type { CustomerSnapshot, DocListQuery, SaleDetail, SaleInput, SaleLineDto, SaleSummary, SettingsDto } from '@shared/api'

const isoDate = z.string().refine((d) => {
  try {
    assertIsoDate(d)
    return true
  } catch {
    return false
  }
}, 'Enter a valid date')

const discountSchema = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('amount'), paise: z.number().int().min(0) }),
    z.object({ kind: z.literal('percent'), bp: z.number().int().min(0).max(10000) })
  ])
  .nullable()

const saleSchema = z.object({
  idempotencyKey: z.string().min(8),
  draftId: z.number().int().positive().nullable(),
  customerId: z.number().int().positive('Choose a customer'),
  billDate: isoDate,
  lines: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        qtyMilli: z.number().int().positive('Quantity must be more than zero'),
        ratePaise: z.number().int().min(0, 'Rate cannot be negative'),
        discount: discountSchema,
        serialIds: z.array(z.number().int().positive())
      })
    )
    .min(1, 'Add at least one item'),
  billDiscount: discountSchema,
  notes: z.string().trim().max(500),
  payment: paymentInputSchema.nullable(),
  finalize: z.boolean()
})

interface ProductInfo {
  id: number
  name: string
  partNo: string
  hsn: string
  unit: string
  decimals: number
  active: number
  trackSerial: number
  warrantyMonths: number
  stockMilli: number
}

function productInfo(db: AppDb, id: number): ProductInfo | undefined {
  return raw(db)
    .prepare(
      `SELECT p.id, p.name, p.part_no AS partNo, p.hsn, u.name AS unit, u.decimals_allowed AS decimals, p.is_active AS active,
              p.track_serial AS trackSerial, p.warranty_months AS warrantyMonths, p.stock_milli AS stockMilli
         FROM product p JOIN unit u ON u.id = p.unit_id WHERE p.id = ?`
    )
    .get(id) as ProductInfo | undefined
}

export function saveSale(db: AppDb, input: SaleInput): SaleDetail {
  const s = saleSchema.parse(input)

  // Rule 17: a second click with the same key returns the first bill.
  const sameKey = raw(db).prepare('SELECT id, status FROM sale WHERE idempotency_key = ?').get(s.idempotencyKey) as
    | { id: number; status: string }
    | undefined
  if (sameKey && sameKey.id !== s.draftId) return getSale(db, sameKey.id)

  let draft: { id: number; status: string; idempotency_key: string } | undefined
  if (s.draftId) {
    draft = raw(db).prepare('SELECT id, status, idempotency_key FROM sale WHERE id = ?').get(s.draftId) as typeof draft
    if (!draft) throw new UserError('Draft bill not found')
    if (draft.status === 'final' && s.finalize) return getSale(db, draft.id) // already finalized by an earlier click
    if (draft.status !== 'draft') throw new UserError('Only draft bills can be changed')
  }

  const cust = raw(db)
    .prepare('SELECT id, name, phone, address, gstin, is_walk_in AS walkIn, is_active AS active FROM customer WHERE id = ?')
    .get(s.customerId) as (CustomerSnapshot & { id: number; walkIn: number; active: number }) | undefined
  if (!cust) throw new UserError('Customer not found')
  if (!cust.active) throw new UserError('This customer is inactive')

  const settings = getSettings(db)
  const infos = s.lines.map((l, i) => {
    const info = productInfo(db, l.productId)
    if (!info) throw new UserError(`Line ${i + 1}: product not found`)
    if (s.finalize && !info.active) throw new UserError(`Line ${i + 1}: ${info.name} is inactive`)
    if (!info.decimals && l.qtyMilli % 1000 !== 0) throw new UserError(`Line ${i + 1}: quantity must be a whole number for ${info.unit}`)
    return info
  })

  const bill = calculateBill({
    scheme: 'composition',
    roundOffToRupee: settings.roundOffToRupee,
    lines: s.lines.map((l) => ({ qtyMilli: l.qtyMilli, ratePaise: l.ratePaise, discount: (l.discount ?? undefined) as Discount | undefined })),
    billDiscount: (s.billDiscount ?? undefined) as Discount | undefined
  })

  if (s.finalize) {
    // Total quantity per product across lines must be in stock (rule 19).
    const need = new Map<number, number>()
    s.lines.forEach((l) => need.set(l.productId, (need.get(l.productId) ?? 0) + l.qtyMilli))
    for (const [pid, qty] of need) {
      const info = infos.find((x) => x.id === pid)!
      assertStockAvailable(info.name, info.stockMilli, qty)
    }
    // Serial-number products: one available serial per unit.
    const usedSerials = new Set<number>()
    s.lines.forEach((l, i) => {
      const info = infos[i]
      if (!info.trackSerial) {
        if (l.serialIds.length) throw new UserError(`Line ${i + 1}: ${info.name} does not track serial numbers`)
        return
      }
      const count = l.qtyMilli / 1000
      if (l.serialIds.length !== count) {
        throw new UserError(`Line ${i + 1}: choose ${count} serial number(s) for ${info.name}`)
      }
      for (const sid of l.serialIds) {
        if (usedSerials.has(sid)) throw new UserError(`Line ${i + 1}: a serial number is chosen twice`)
        usedSerials.add(sid)
        const sr = raw(db).prepare('SELECT product_id, status, serial_no FROM serial_number WHERE id = ?').get(sid) as
          | { product_id: number; status: string; serial_no: string }
          | undefined
        if (!sr || sr.product_id !== l.productId) throw new UserError(`Line ${i + 1}: serial number not found for ${info.name}`)
        if (sr.status !== 'in_stock') throw new UserError(`Line ${i + 1}: serial ${sr.serial_no} is not in stock`)
      }
    })
    const paid = s.payment?.amountPaise ?? 0
    if (paid > bill.totalPaise) throw new UserError('Amount received is more than the bill total')
    if (cust.walkIn && paid !== bill.totalPaise) {
      throw new UserError('Cash customer must pay the full amount. Choose or add the customer to give credit.')
    }
  }

  const id = db.transaction((tx) => {
    const values = {
      customerId: s.customerId,
      billDate: s.billDate,
      subtotalPaise: bill.subtotalPaise,
      lineDiscountPaise: bill.lineDiscountPaise,
      billDiscountPaise: bill.billDiscountPaise,
      taxPaise: 0,
      roundOffPaise: bill.roundOffPaise,
      totalPaise: bill.totalPaise,
      notes: s.notes,
      updatedAt: new Date().toISOString()
    }
    let saleId: number
    if (draft) {
      saleId = draft.id
      tx.update(sale).set(values).where(eq(sale.id, saleId)).run()
      raw(db).prepare('DELETE FROM sale_line WHERE sale_id = ?').run(saleId)
    } else {
      saleId = tx
        .insert(sale)
        .values({ ...values, idempotencyKey: s.idempotencyKey, docKind: 'BOS', status: 'draft' })
        .returning({ id: sale.id })
        .get().id
    }

    const lineIds = s.lines.map((l, i) => {
      const info = infos[i]
      const calc = bill.lines[i]
      const prod = loadProduct(tx, l.productId)
      const unitCost = prod.avgCostPaise
      return tx
        .insert(saleLine)
        .values({
          saleId,
          productId: l.productId,
          nameSnapshot: info.name,
          partNoSnapshot: info.partNo,
          unitSnapshot: info.unit,
          hsnSnapshot: info.hsn,
          qtyMilli: l.qtyMilli,
          ratePaise: l.ratePaise,
          grossPaise: calc.grossPaise,
          lineDiscountPaise: calc.lineDiscountPaise,
          billDiscountSharePaise: calc.billDiscountSharePaise,
          netPaise: calc.netPaise,
          unitCostPaise: unitCost,
          costPaise: costOfSale(unitCost, l.qtyMilli)
        })
        .returning({ id: saleLine.id })
        .get().id
    })

    if (s.finalize) finalizeTx(db, tx, saleId, s, infos, lineIds, cust, settings)
    else audit(tx, 'sale_draft_save', 'sale', saleId)
    return saleId
  })
  return getSale(db, id)
}

function finalizeTx(
  db: AppDb,
  tx: Tx,
  saleId: number,
  s: z.infer<typeof saleSchema>,
  infos: ProductInfo[],
  lineIds: number[],
  cust: CustomerSnapshot,
  settings: SettingsDto
): void {
  const number = takeNextNumber(tx, 'BOS', s.billDate)
  s.lines.forEach((l, i) => {
    const prod = loadProduct(tx, l.productId)
    moveStock(tx, prod, -l.qtyMilli, 'sale', saleId, prod.avgCostPaise, s.billDate)
    const warrantyUntil = infos[i].warrantyMonths > 0 ? addMonths(s.billDate, infos[i].warrantyMonths) : null
    for (const sid of l.serialIds) {
      tx.update(serialNumber)
        .set({ status: 'sold', saleLineId: lineIds[i], warrantyUntil, updatedAt: new Date().toISOString() })
        .where(eq(serialNumber.id, sid))
        .run()
    }
  })
  const total = (raw(db).prepare('SELECT total_paise AS t FROM sale WHERE id = ?').get(saleId) as { t: number }).t
  tx.update(sale)
    .set({
      number,
      status: 'final',
      finalizedAt: nowIso(),
      customerSnapshot: { name: cust.name, phone: cust.phone, address: cust.address, gstin: cust.gstin },
      shopSnapshot: settings
    })
    .where(eq(sale.id, saleId))
    .run()
  if (s.payment && s.payment.amountPaise > 0) {
    recordPaymentTx(db, tx, 'customer', s.customerId, s.payment, s.billDate, `Received with ${number}`, {
      docType: 'sale',
      docId: saleId,
      duePaise: total
    })
  }
  audit(tx, 'sale_finalize', 'sale', saleId, { number, totalPaise: total })
}

/** Cancel a final bill: stock goes back at the cost it left with; payments stay as customer credit. */
export function cancelSale(db: AppDb, id: number, reason: string): SaleDetail {
  const why = reason.trim()
  if (why.length < 3) throw new UserError('Enter a reason for cancelling')
  const doc = getSale(db, id)
  if (doc.status !== 'final') throw new UserError('Only a final bill can be cancelled')
  const returned = raw(db)
    .prepare(`SELECT COUNT(*) AS n FROM sales_return WHERE sale_id = ? AND status = 'final'`)
    .get(id) as { n: number }
  if (returned.n) throw new UserError('This bill has returns; it cannot be cancelled')

  db.transaction((tx) => {
    for (const l of doc.lines) {
      const prod = loadProduct(tx, l.productId)
      receiveStock(tx, prod, l.qtyMilli, l.costPaise, 'sale_cancel', id, doc.billDate, why)
      if (l.serials.length) {
        raw(db)
          .prepare(`UPDATE serial_number SET status = 'in_stock', sale_line_id = NULL, warranty_until = NULL WHERE sale_line_id = ?`)
          .run(l.id)
      }
    }
    tx.update(sale)
      .set({ status: 'cancelled', cancelReason: why, updatedAt: new Date().toISOString() })
      .where(eq(sale.id, id))
      .run()
    audit(tx, 'sale_cancel', 'sale', id, { reason: why, number: doc.number })
  })
  return getSale(db, id)
}

export function deleteDraft(db: AppDb, id: number): true {
  const row = raw(db).prepare('SELECT status FROM sale WHERE id = ?').get(id) as { status: string } | undefined
  if (!row) throw new UserError('Bill not found')
  if (row.status !== 'draft') throw new UserError('Only drafts can be deleted; final bills are cancelled instead')
  db.transaction((tx) => {
    raw(db).prepare('DELETE FROM sale_line WHERE sale_id = ?').run(id)
    raw(db).prepare('DELETE FROM sale WHERE id = ?').run(id)
    audit(tx, 'sale_draft_delete', 'sale', id)
  })
  return true
}

const SUMMARY_SELECT = `
  SELECT s.id, s.number, s.customer_id AS customerId,
         COALESCE(json_extract(s.customer_snapshot, '$.name'), c.name) AS customerName,
         s.bill_date AS billDate, s.total_paise AS totalPaise, s.paid_paise AS paidPaise, s.status
    FROM sale s JOIN customer c ON c.id = s.customer_id`

export function listSales(db: AppDb, q: DocListQuery = {}): SaleSummary[] {
  const where: string[] = []
  const params: Record<string, unknown> = {}
  if (q.search?.trim()) {
    where.push(`(s.number LIKE @q OR c.name LIKE @q OR c.phone LIKE @q)`)
    params.q = `%${q.search.trim()}%`
  }
  if (q.from) {
    where.push('s.bill_date >= @from')
    params.from = q.from
  }
  if (q.to) {
    where.push('s.bill_date <= @to')
    params.to = q.to
  }
  if (q.status) {
    where.push('s.status = @status')
    params.status = q.status
  }
  return raw(db)
    .prepare(`${SUMMARY_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.bill_date DESC, s.id DESC LIMIT 1000`)
    .all(params) as SaleSummary[]
}

export function getSale(db: AppDb, id: number): SaleDetail {
  const head = raw(db)
    .prepare(
      `SELECT s.id, s.number, s.customer_id AS customerId, s.bill_date AS billDate, s.total_paise AS totalPaise,
              s.paid_paise AS paidPaise, s.status, s.subtotal_paise AS subtotalPaise, s.line_discount_paise AS lineDiscountPaise,
              s.bill_discount_paise AS billDiscountPaise, s.round_off_paise AS roundOffPaise, s.notes, s.cancel_reason AS cancelReason,
              s.customer_snapshot AS customerSnapshot, s.shop_snapshot AS shopSnapshot,
              c.name AS cName, c.phone AS cPhone, c.address AS cAddress, c.gstin AS cGstin
         FROM sale s JOIN customer c ON c.id = s.customer_id WHERE s.id = ?`
    )
    .get(id) as
    | (Omit<SaleDetail, 'lines' | 'customer' | 'shop' | 'customerName'> & {
        customerSnapshot: string | null
        shopSnapshot: string | null
        cName: string
        cPhone: string
        cAddress: string
        cGstin: string
      })
    | undefined
  if (!head) throw new UserError('Bill not found')
  const lines = raw(db)
    .prepare(
      `SELECT sl.id, sl.product_id AS productId, sl.name_snapshot AS name, sl.part_no_snapshot AS partNo, sl.unit_snapshot AS unit,
              sl.hsn_snapshot AS hsn, sl.qty_milli AS qtyMilli, sl.rate_paise AS ratePaise, sl.gross_paise AS grossPaise,
              sl.line_discount_paise AS lineDiscountPaise, sl.bill_discount_share_paise AS billDiscountSharePaise,
              sl.net_paise AS netPaise, sl.cost_paise AS costPaise
         FROM sale_line sl WHERE sl.sale_id = ? ORDER BY sl.id`
    )
    .all(id) as Omit<SaleLineDto, 'serials'>[]
  const serialStmt = raw(db).prepare('SELECT id, serial_no AS serialNo FROM serial_number WHERE sale_line_id = ? ORDER BY serial_no')

  const { customerSnapshot, shopSnapshot, cName, cPhone, cAddress, cGstin, ...rest } = head
  const customer: CustomerSnapshot = customerSnapshot
    ? (JSON.parse(customerSnapshot) as CustomerSnapshot)
    : { name: cName, phone: cPhone, address: cAddress, gstin: cGstin }
  const shop: SettingsDto = shopSnapshot ? (JSON.parse(shopSnapshot) as SettingsDto) : getSettings(db)
  return {
    ...rest,
    customerName: customer.name,
    customer,
    shop,
    lines: lines.map((l) => ({ ...l, serials: serialStmt.all(l.id) as { id: number; serialNo: string }[] }))
  }
}
