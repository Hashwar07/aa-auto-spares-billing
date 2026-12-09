/**
 * Bill calculation. Pure functions, used by the core when a bill is saved and by
 * the billing screen to show live totals. Same inputs always give the same paise.
 *
 * Composition scheme (current): no tax lines; the customer pays one final price.
 * Regular scheme (future switch): CGST + SGST per line, price inclusive or exclusive.
 */
import {
  MoneyError,
  divRound,
  lineAmount,
  mulDivRound,
  percentOf,
  roundToRupee,
  type BasisPoints,
  type Milli,
  type Paise
} from './money'

export type Discount = { kind: 'amount'; paise: Paise } | { kind: 'percent'; bp: BasisPoints }

export type GstScheme = 'composition' | 'regular'

export interface BillLineInput {
  qtyMilli: Milli
  ratePaise: Paise
  discount?: Discount
  /** Regular scheme only. */
  gstRateBp?: BasisPoints
  /** Regular scheme only: true if the rate already includes GST. */
  priceIncludesGst?: boolean
}

export interface BillInput {
  scheme: GstScheme
  lines: BillLineInput[]
  billDiscount?: Discount
  roundOffToRupee: boolean
}

export interface BillLineResult {
  grossPaise: Paise // qty × rate
  lineDiscountPaise: Paise
  billDiscountSharePaise: Paise
  netPaise: Paise // gross − discounts (what the customer pays for this line, before round off)
  taxablePaise: Paise // regular scheme; equals net under composition
  cgstPaise: Paise
  sgstPaise: Paise
  taxPaise: Paise
}

export interface BillResult {
  lines: BillLineResult[]
  subtotalPaise: Paise // sum of gross
  lineDiscountPaise: Paise
  billDiscountPaise: Paise
  taxPaise: Paise
  beforeRoundOffPaise: Paise
  roundOffPaise: Paise
  totalPaise: Paise
}

export class BillError extends MoneyError {}

function discountAmount(base: Paise, d: Discount | undefined, what: string): Paise {
  if (!d) return 0
  let amount: Paise
  if (d.kind === 'amount') {
    if (!Number.isSafeInteger(d.paise) || d.paise < 0) throw new BillError(`${what} cannot be negative`)
    amount = d.paise
  } else {
    if (!Number.isSafeInteger(d.bp) || d.bp < 0 || d.bp > 10000) {
      throw new BillError(`${what} must be between 0% and 100%`)
    }
    amount = percentOf(base, d.bp)
  }
  if (amount > base) throw new BillError(`${what} is more than the amount`)
  return amount
}

/**
 * Split `total` across `weights` in proportion, so the parts add up exactly
 * (largest remainder method). Used to spread a bill discount over its lines.
 */
export function allocateProportionally(total: Paise, weights: Paise[]): Paise[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (total === 0 || sum === 0) return weights.map(() => 0)
  if (total < 0 || weights.some((w) => w < 0)) throw new BillError('Cannot allocate negative amounts')
  // BigInt keeps total × weight exact even for very large bills
  const base = weights.map((w) => Number((BigInt(total) * BigInt(w)) / BigInt(sum)))
  const remainders = weights.map((w, i) => ({
    i,
    r: (BigInt(total) * BigInt(w)) % BigInt(sum)
  }))
  let left = total - base.reduce((a, b) => a + b, 0)
  remainders.sort((a, b) => (b.r > a.r ? 1 : b.r < a.r ? -1 : a.i - b.i))
  for (const { i } of remainders) {
    if (left <= 0) break
    base[i] += 1
    left -= 1
  }
  return base
}

export function calculateBill(input: BillInput): BillResult {
  if (input.lines.length === 0) throw new BillError('A bill needs at least one item')

  const partial = input.lines.map((line, idx) => {
    const n = idx + 1
    if (!Number.isSafeInteger(line.qtyMilli) || line.qtyMilli <= 0) {
      throw new BillError(`Line ${n}: quantity must be more than zero`)
    }
    if (!Number.isSafeInteger(line.ratePaise) || line.ratePaise < 0) {
      throw new BillError(`Line ${n}: rate cannot be negative`)
    }
    const grossPaise = lineAmount(line.ratePaise, line.qtyMilli)
    const lineDiscountPaise = discountAmount(grossPaise, line.discount, `Line ${n} discount`)
    return { grossPaise, lineDiscountPaise, afterLineDiscount: grossPaise - lineDiscountPaise }
  })

  const afterLineTotal = partial.reduce((a, l) => a + l.afterLineDiscount, 0)
  const billDiscountPaise = discountAmount(afterLineTotal, input.billDiscount, 'Bill discount')
  const shares = allocateProportionally(
    billDiscountPaise,
    partial.map((l) => l.afterLineDiscount)
  )

  const lines: BillLineResult[] = partial.map((l, i) => {
    const netPaise = l.afterLineDiscount - shares[i]
    const src = input.lines[i]
    let taxablePaise = netPaise
    let cgstPaise = 0
    let sgstPaise = 0
    if (input.scheme === 'regular' && (src.gstRateBp ?? 0) > 0) {
      const rate = src.gstRateBp ?? 0
      if (src.priceIncludesGst) {
        taxablePaise = mulDivRound(netPaise, 10000, 10000 + rate)
        const tax = netPaise - taxablePaise
        cgstPaise = divRound(tax, 2)
        sgstPaise = tax - cgstPaise
      } else {
        cgstPaise = mulDivRound(netPaise, rate, 20000)
        sgstPaise = cgstPaise
      }
    }
    return {
      grossPaise: l.grossPaise,
      lineDiscountPaise: l.lineDiscountPaise,
      billDiscountSharePaise: shares[i],
      netPaise,
      taxablePaise,
      cgstPaise,
      sgstPaise,
      taxPaise: cgstPaise + sgstPaise
    }
  })

  const subtotalPaise = lines.reduce((a, l) => a + l.grossPaise, 0)
  const lineDiscountPaise = lines.reduce((a, l) => a + l.lineDiscountPaise, 0)
  const taxPaise = lines.reduce((a, l) => a + l.taxPaise, 0)
  // Inclusive-price tax is already inside net; only exclusive tax is added on top.
  const addedTax = lines.reduce(
    (a, l, i) => a + (input.lines[i].priceIncludesGst ? 0 : l.taxPaise),
    0
  )
  const beforeRoundOffPaise = lines.reduce((a, l) => a + l.netPaise, 0) + addedTax
  const { totalPaise, roundOffPaise } = input.roundOffToRupee
    ? roundToRupee(beforeRoundOffPaise)
    : { totalPaise: beforeRoundOffPaise, roundOffPaise: 0 }

  return {
    lines,
    subtotalPaise,
    lineDiscountPaise,
    billDiscountPaise,
    taxPaise,
    beforeRoundOffPaise,
    roundOffPaise,
    totalPaise
  }
}
