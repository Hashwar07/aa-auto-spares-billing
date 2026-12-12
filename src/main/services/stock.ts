/**
 * Stock changes. Every change goes through moveStock, which updates the product's
 * quantity and writes a stock_movement row (rule 18) and never lets stock go below zero (rule 19).
 */
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDb } from '../db/client'
import { product, stockMovement, STOCK_DOC_TYPES } from '../db/schema'
import { assertStockAvailable, weightedAverageCost } from '../core/costing'
import { todayLocal } from '../core/financial-year'
import { lineAmount, mulDivRound } from '@shared/money'
import { audit, raw, UserError, type Tx } from './common'
import { getProduct } from './products'
import type { ProductDto, SerialDto, StockAdjustInput, StockMovementDto } from '@shared/api'

type StockDocType = (typeof STOCK_DOC_TYPES)[number]

export interface ProductRow {
  id: number
  name: string
  stockMilli: number
  avgCostPaise: number
  isActive: boolean
  trackSerial: boolean
}

export function loadProduct(tx: Tx, id: number): ProductRow {
  const row = tx
    .select({
      id: product.id,
      name: product.name,
      stockMilli: product.stockMilli,
      avgCostPaise: product.avgCostPaise,
      isActive: product.isActive,
      trackSerial: product.trackSerial
    })
    .from(product)
    .where(eq(product.id, id))
    .get()
  if (!row) throw new UserError(`Product ${id} not found`)
  return row
}

/** Change stock and record the movement. Returns the new stock. */
export function moveStock(
  tx: Tx,
  p: ProductRow,
  qtyChangeMilli: number,
  docType: StockDocType,
  docId: number | null,
  unitCostPaise: number,
  date: string,
  note = ''
): number {
  if (qtyChangeMilli < 0) assertStockAvailable(p.name, p.stockMilli, -qtyChangeMilli)
  const balance = p.stockMilli + qtyChangeMilli
  tx.update(product)
    .set({ stockMilli: balance, updatedAt: new Date().toISOString() })
    .where(eq(product.id, p.id))
    .run()
  tx.insert(stockMovement)
    .values({
      productId: p.id,
      movementDate: date,
      qtyChangeMilli,
      docType,
      docId,
      unitCostPaise,
      balanceAfterMilli: balance,
      note
    })
    .run()
  p.stockMilli = balance
  return balance
}

/** Stock coming in at a known total cost: update the weighted average, then move stock. */
export function receiveStock(
  tx: Tx,
  p: ProductRow,
  qtyMilli: number,
  totalCostPaise: number,
  docType: StockDocType,
  docId: number | null,
  date: string,
  note = ''
): void {
  const newAvg = weightedAverageCost(p.stockMilli, p.avgCostPaise, qtyMilli, totalCostPaise)
  tx.update(product).set({ avgCostPaise: newAvg }).where(eq(product.id, p.id)).run()
  p.avgCostPaise = newAvg
  moveStock(tx, p, qtyMilli, docType, docId, mulDivRound(totalCostPaise, 1000, qtyMilli), date, note)
}

/**
 * Stock going back out at the cost it came in with (purchase cancelled or returned):
 * take that value out of the average so the remaining stock keeps a fair cost.
 */
export function removeReceivedStock(
  tx: Tx,
  p: ProductRow,
  qtyMilli: number,
  totalCostPaise: number,
  docType: StockDocType,
  docId: number | null,
  date: string,
  note = ''
): void {
  assertStockAvailable(p.name, p.stockMilli, qtyMilli)
  const remaining = p.stockMilli - qtyMilli
  if (remaining > 0) {
    const value = lineAmount(p.avgCostPaise, p.stockMilli) - totalCostPaise
    const newAvg = Math.max(0, mulDivRound(value, 1000, remaining))
    tx.update(product).set({ avgCostPaise: newAvg }).where(eq(product.id, p.id)).run()
    p.avgCostPaise = newAvg
  }
  moveStock(tx, p, -qtyMilli, docType, docId, mulDivRound(totalCostPaise, 1000, qtyMilli), date, note)
}

const adjustSchema = z.object({
  productId: z.number().int().positive(),
  qtyChangeMilli: z
    .number()
    .int()
    .refine((n) => n !== 0, 'Enter a quantity to add or remove'),
  unitCostPaise: z.number().int().min(0).nullable(),
  reason: z.string().trim().min(3, 'Enter a reason for the adjustment').max(200)
})

/** Manual correction: damaged, lost, found, counting difference. */
export function adjustStock(db: AppDb, input: StockAdjustInput): ProductDto {
  const a = adjustSchema.parse(input)
  const info = getProduct(db, a.productId)
  if (info.trackSerial) throw new UserError('Serial-number products are adjusted through purchases, bills and returns')
  const unit = raw(db).prepare('SELECT decimals_allowed AS d FROM unit WHERE id = ?').get(info.unitId) as { d: number }
  if (!unit.d && a.qtyChangeMilli % 1000 !== 0) throw new UserError(`Quantity must be a whole number for ${info.unitName}`)
  db.transaction((tx) => {
    const p = loadProduct(tx, a.productId)
    if (a.qtyChangeMilli > 0) {
      const unitCost = a.unitCostPaise ?? p.avgCostPaise
      receiveStock(tx, p, a.qtyChangeMilli, lineAmount(unitCost, a.qtyChangeMilli), 'adjustment', null, todayLocal(), a.reason)
    } else {
      moveStock(tx, p, a.qtyChangeMilli, 'adjustment', null, p.avgCostPaise, todayLocal(), a.reason)
    }
    audit(tx, 'stock_adjust', 'product', a.productId, a)
  })
  return getProduct(db, a.productId)
}

export function listMovements(db: AppDb, productId: number, limit = 500): StockMovementDto[] {
  return raw(db)
    .prepare(
      `SELECT m.id, m.movement_date AS date, m.qty_change_milli AS qtyChangeMilli, m.doc_type AS docType, m.doc_id AS docId,
              CASE
                WHEN m.doc_type IN ('sale', 'sale_cancel') THEN (SELECT number FROM sale WHERE id = m.doc_id)
                WHEN m.doc_type IN ('purchase', 'purchase_cancel') THEN (SELECT number FROM purchase WHERE id = m.doc_id)
                ELSE NULL END AS docNumber,
              m.unit_cost_paise AS unitCostPaise, m.balance_after_milli AS balanceAfterMilli, m.note
         FROM stock_movement m WHERE m.product_id = ? ORDER BY m.id DESC LIMIT ?`
    )
    .all(productId, limit) as StockMovementDto[]
}

export function listSerials(db: AppDb, productId: number, status: SerialDto['status'] | null): SerialDto[] {
  return raw(db)
    .prepare(
      `SELECT id, serial_no AS serialNo, status FROM serial_number
        WHERE product_id = @productId ${status ? 'AND status = @status' : ''} ORDER BY serial_no`
    )
    .all(status ? { productId, status } : { productId }) as SerialDto[]
}
