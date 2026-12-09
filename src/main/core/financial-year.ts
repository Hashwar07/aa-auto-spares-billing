/**
 * Indian financial year (1 April – 31 March) and document numbering.
 * Bill numbers look like BOS/2026-27/0001 and must stay within 16 characters.
 */

export interface FinancialYearInfo {
  label: string // 2026-27
  startDate: string // 2026-04-01
  endDate: string // 2027-03-31
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function assertIsoDate(date: string): void {
  const m = DATE_RE.exec(date)
  if (!m) throw new Error(`Invalid date "${date}", expected YYYY-MM-DD`)
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const check = new Date(Date.UTC(y, mo - 1, d))
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new Error(`Invalid date "${date}"`)
  }
}

export function financialYearOf(date: string): FinancialYearInfo {
  assertIsoDate(date)
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const startYear = month >= 4 ? year : year - 1
  const endYear = startYear + 1
  return {
    label: `${startYear}-${String(endYear % 100).padStart(2, '0')}`,
    startDate: `${startYear}-04-01`,
    endDate: `${endYear}-03-31`
  }
}

export const MAX_DOC_NUMBER_LENGTH = 16

/**
 * formatDocNumber('BOS', '2026-27', 1) → "BOS/2026-27/0001".
 * After 9,999 documents in a year the year is shortened so the number still fits
 * 16 characters: "BOS/26-27/10000".
 */
export function formatDocNumber(prefix: string, fyLabel: string, n: number): string {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error(`Invalid document number ${n}`)
  const year = n > 9999 ? fyLabel.slice(2) : fyLabel
  const result = `${prefix}/${year}/${String(n).padStart(4, '0')}`
  if (result.length > MAX_DOC_NUMBER_LENGTH) {
    throw new Error(`Document number "${result}" is longer than ${MAX_DOC_NUMBER_LENGTH} characters`)
  }
  return result
}

/** Today's date as YYYY-MM-DD in the laptop's local time. */
export function todayLocal(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
