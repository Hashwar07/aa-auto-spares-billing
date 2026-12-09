/**
 * Money and quantity helpers. Shared by the core (main process) and the screens.
 *
 * Money is always an integer number of paise. Quantities are integer thousandths
 * of a unit ("milli"). Percentages are integer basis points (18% = 1800).
 * No floating-point arithmetic is used on stored values.
 */

export type Paise = number
export type Milli = number
export type BasisPoints = number

export class MoneyError extends Error {}

function assertSafeInt(n: number, what: string): void {
  if (!Number.isSafeInteger(n)) throw new MoneyError(`${what} must be a whole number, got ${n}`)
}

/**
 * Divide two integers and round half away from zero (₹0.005 → ₹0.01).
 * Uses BigInt so large products never lose precision.
 */
export function divRound(numerator: number, denominator: number): number {
  assertSafeInt(numerator, 'numerator')
  assertSafeInt(denominator, 'denominator')
  if (denominator === 0) throw new MoneyError('Division by zero')
  const n = BigInt(numerator)
  const d = BigInt(denominator)
  const negative = n < 0n !== d < 0n
  const an = n < 0n ? -n : n
  const ad = d < 0n ? -d : d
  const q = (an * 2n + ad) / (ad * 2n)
  const result = Number(q)
  return negative && result !== 0 ? -result : result
}

/** Multiply then divide with half-away-from-zero rounding: round(a * b / c). */
export function mulDivRound(a: number, b: number, c: number): number {
  assertSafeInt(a, 'a')
  assertSafeInt(b, 'b')
  assertSafeInt(c, 'c')
  if (c === 0) throw new MoneyError('Division by zero')
  const p = BigInt(a) * BigInt(b)
  const d = BigInt(c)
  const negative = p < 0n !== d < 0n
  const ap = p < 0n ? -p : p
  const ad = d < 0n ? -d : d
  const q = Number((ap * 2n + ad) / (ad * 2n))
  return negative && q !== 0 ? -q : q
}

/** Parse a decimal string with up to `scale` decimal places into an integer. */
function parseScaled(input: string, scale: number, what: string): number {
  const s = input.trim().replace(/,/g, '').replace(/^₹\s*/, '')
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(s)
  if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) {
    throw new MoneyError(`"${input}" is not a valid ${what}`)
  }
  const frac = m[3] ?? ''
  if (frac.length > scale) throw new MoneyError(`${what} can have at most ${scale} decimal places`)
  const whole = m[2] === '' ? '0' : m[2]
  const digits = whole + frac.padEnd(scale, '0')
  const value = Number(digits)
  assertSafeInt(value, what)
  return m[1] ? -value : value
}

/** "1,234.50" or "₹1234.5" → 123450 paise. */
export function rupeesToPaise(input: string | number): Paise {
  return parseScaled(String(input), 2, 'amount')
}

/** "2.5" → 2500 milli. */
export function qtyToMilli(input: string | number): Milli {
  return parseScaled(String(input), 3, 'quantity')
}

/** "18" or "2.5" → basis points (1800, 250). */
export function percentToBp(input: string | number): BasisPoints {
  return parseScaled(String(input), 2, 'percentage')
}

/** Indian digit grouping: 1234567 → "12,34,567". */
export function groupIndian(whole: string): string {
  if (whole.length <= 3) return whole
  const last3 = whole.slice(-3)
  const rest = whole.slice(0, -3)
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3
}

/** 123450 → "1,234.50". */
export function formatPaise(paise: Paise): string {
  assertSafeInt(paise, 'amount')
  const negative = paise < 0
  const abs = Math.abs(paise)
  const whole = Math.floor(abs / 100).toString()
  const frac = (abs % 100).toString().padStart(2, '0')
  return `${negative ? '-' : ''}${groupIndian(whole)}.${frac}`
}

/** 123450 → "₹1,234.50". */
export function formatRupees(paise: Paise): string {
  const s = formatPaise(paise)
  return s.startsWith('-') ? `-₹${s.slice(1)}` : `₹${s}`
}

/** 2500 → "2.5", 3000 → "3". */
export function formatQty(milli: Milli): string {
  assertSafeInt(milli, 'quantity')
  const negative = milli < 0
  const abs = Math.abs(milli)
  const whole = Math.floor(abs / 1000)
  const frac = (abs % 1000).toString().padStart(3, '0').replace(/0+$/, '')
  return `${negative ? '-' : ''}${whole}${frac ? '.' + frac : ''}`
}

/** amount × qty, where qty is in milli: round(rate * qty / 1000). */
export function lineAmount(ratePaise: Paise, qtyMilli: Milli): Paise {
  return mulDivRound(ratePaise, qtyMilli, 1000)
}

/** Percentage of an amount: round(amount * bp / 10000). */
export function percentOf(amountPaise: Paise, bp: BasisPoints): Paise {
  return mulDivRound(amountPaise, bp, 10000)
}

/**
 * Round a bill total to the nearest rupee (50 paise rounds up).
 * Returns the rounded total and the round-off adjustment (rounded − original).
 */
export function roundToRupee(paise: Paise): { totalPaise: Paise; roundOffPaise: Paise } {
  const totalPaise = divRound(paise, 100) * 100
  return { totalPaise, roundOffPaise: totalPaise - paise }
}
