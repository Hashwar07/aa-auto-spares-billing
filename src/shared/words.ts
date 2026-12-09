/**
 * Amount in words, Indian numbering (thousand, lakh, crore).
 * 1180000 paise → "Eleven Thousand Eight Hundred Rupees Only".
 */
import type { Paise } from './money'

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen'
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function belowHundred(n: number): string {
  if (n < 20) return ONES[n]
  const t = TENS[Math.floor(n / 10)]
  const o = ONES[n % 10]
  return o ? `${t} ${o}` : t
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  const parts: string[] = []
  if (h) parts.push(`${ONES[h]} Hundred`)
  if (r) parts.push(belowHundred(r))
  return parts.join(' ')
}

/** Whole number in Indian words. 0 → "Zero". */
export function numberToIndianWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`Cannot convert ${n} to words`)
  if (n === 0) return 'Zero'
  const parts: string[] = []
  const crore = Math.floor(n / 10_000_000)
  let rest = n % 10_000_000
  const lakh = Math.floor(rest / 100_000)
  rest %= 100_000
  const thousand = Math.floor(rest / 1000)
  rest %= 1000
  if (crore) parts.push(`${numberToIndianWords(crore)} Crore`)
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`)
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`)
  if (rest) parts.push(belowThousand(rest))
  return parts.join(' ')
}

/** 130225 → "One Thousand Three Hundred Two Rupees and Twenty Five Paise Only". */
export function amountInWords(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) throw new Error(`Invalid amount ${paise}`)
  const negative = paise < 0
  const abs = Math.abs(paise)
  const rupees = Math.floor(abs / 100)
  const p = abs % 100
  let text = `${numberToIndianWords(rupees)} Rupee${rupees === 1 ? '' : 's'}`
  if (p) text += ` and ${belowHundred(p)} Paise`
  return `${negative ? 'Minus ' : ''}${text} Only`
}
