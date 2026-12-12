import { formatPaise, formatQty, percentToBp, qtyToMilli, rupeesToPaise } from '@shared/money'

export { formatPaise, formatQty }

export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function monthStart(): string {
  return today().slice(0, 8) + '01'
}

/** 2026-12-12 → 12-12-2026 */
export function dmy(iso: string): string {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}-${m}-${y}`
}

export function rupees(paise: number): string {
  return `₹${formatPaise(paise)}`
}

/** Parse what the user typed; null when it is not a valid amount. */
export function tryPaise(s: string): number | null {
  if (s.trim() === '') return 0
  try {
    return rupeesToPaise(s)
  } catch {
    return null
  }
}

export function tryMilli(s: string): number | null {
  if (s.trim() === '') return null
  try {
    return qtyToMilli(s)
  } catch {
    return null
  }
}

export function tryBp(s: string): number | null {
  if (s.trim() === '') return 0
  try {
    return percentToBp(s)
  } catch {
    return null
  }
}

/** Paise as an editable string without grouping: 123450 → "1234.50", 0 → "". */
export function paiseInput(paise: number): string {
  return paise ? formatPaise(paise).replace(/,/g, '') : ''
}

export function newKey(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export const MODE_LABEL: Record<'cash' | 'upi' | 'bank', string> = { cash: 'Cash', upi: 'UPI', bank: 'Bank' }
