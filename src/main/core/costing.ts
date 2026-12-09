/**
 * Purchase cost, weighted average cost, stock checks and profit.
 *
 * Composition scheme: GST paid on purchases cannot be claimed back,
 * so it is part of the cost of the goods.
 */
import { BillError } from '@shared/billing'
import { formatQty, lineAmount, mulDivRound, percentOf, type BasisPoints, type Milli, type Paise } from '@shared/money'
import type { GstScheme } from '@shared/billing'

export interface PurchaseLineInput {
  qtyMilli: Milli
  ratePaise: Paise // per unit, before GST
  gstRateBp: BasisPoints // 0 for a bill without GST
}

export interface PurchaseLineResult {
  taxablePaise: Paise
  gstPaise: Paise
  lineCostPaise: Paise // what goes into stock value
  unitCostPaise: Paise
}

export function calculatePurchaseLine(line: PurchaseLineInput, scheme: GstScheme): PurchaseLineResult {
  if (!Number.isSafeInteger(line.qtyMilli) || line.qtyMilli <= 0) {
    throw new BillError('Purchase quantity must be more than zero')
  }
  if (!Number.isSafeInteger(line.ratePaise) || line.ratePaise < 0) {
    throw new BillError('Purchase rate cannot be negative')
  }
  const taxablePaise = lineAmount(line.ratePaise, line.qtyMilli)
  const gstPaise = percentOf(taxablePaise, line.gstRateBp)
  // Regular scheme claims GST back as input credit, so it is not a cost.
  const lineCostPaise = scheme === 'composition' ? taxablePaise + gstPaise : taxablePaise
  const unitCostPaise = mulDivRound(lineCostPaise, 1000, line.qtyMilli)
  return { taxablePaise, gstPaise, lineCostPaise, unitCostPaise }
}

/**
 * New weighted average cost per unit after stock comes in.
 * If existing stock is zero or negative, the incoming cost becomes the average.
 */
export function weightedAverageCost(
  stockMilli: Milli,
  avgCostPaise: Paise,
  inQtyMilli: Milli,
  inLineCostPaise: Paise
): Paise {
  if (inQtyMilli <= 0) throw new Error('Incoming quantity must be more than zero')
  if (stockMilli <= 0) return mulDivRound(inLineCostPaise, 1000, inQtyMilli)
  const existingValue = lineAmount(avgCostPaise, stockMilli)
  return mulDivRound(existingValue + inLineCostPaise, 1000, stockMilli + inQtyMilli)
}

export class InsufficientStockError extends Error {
  constructor(
    public readonly productName: string,
    public readonly availableMilli: Milli,
    public readonly requestedMilli: Milli
  ) {
    super(
      `Not enough stock for ${productName}: available ${formatQty(availableMilli)}, requested ${formatQty(requestedMilli)}`
    )
  }
}

/** Rule 19: stock can never go below zero. */
export function assertStockAvailable(productName: string, availableMilli: Milli, requestedMilli: Milli): void {
  if (requestedMilli > availableMilli) {
    throw new InsufficientStockError(productName, availableMilli, requestedMilli)
  }
}

/** Cost of goods sold for a sale line, from the average cost at that moment. */
export function costOfSale(unitCostPaise: Paise, qtyMilli: Milli): Paise {
  return lineAmount(unitCostPaise, qtyMilli)
}
