import { describe, expect, it } from 'vitest'
import {
  divRound,
  formatPaise,
  formatQty,
  formatRupees,
  lineAmount,
  percentOf,
  percentToBp,
  qtyToMilli,
  roundToRupee,
  rupeesToPaise
} from '@shared/money'
import { amountInWords, numberToIndianWords } from '@shared/words'

describe('rupeesToPaise', () => {
  it.each([
    ['100', 10000],
    ['100.00', 10000],
    ['450.75', 45075],
    ['1,234.50', 123450],
    ['₹25,000', 2500000],
    ['0.1', 10],
    ['.5', 50],
    ['-12.30', -1230]
  ])('%s → %i paise', (input, expected) => {
    expect(rupeesToPaise(input)).toBe(expected)
  })

  it('rejects more than 2 decimals and junk', () => {
    expect(() => rupeesToPaise('1.234')).toThrow()
    expect(() => rupeesToPaise('abc')).toThrow()
    expect(() => rupeesToPaise('')).toThrow()
  })
})

describe('quantities and percentages', () => {
  it('parses quantities to milli', () => {
    expect(qtyToMilli('2.5')).toBe(2500)
    expect(qtyToMilli('3')).toBe(3000)
    expect(qtyToMilli('0.125')).toBe(125)
    expect(() => qtyToMilli('1.2345')).toThrow()
  })
  it('parses percentages to basis points', () => {
    expect(percentToBp('18')).toBe(1800)
    expect(percentToBp('2.5')).toBe(250)
  })
})

describe('formatting', () => {
  it('uses Indian grouping', () => {
    expect(formatPaise(123450)).toBe('1,234.50')
    expect(formatPaise(1234567890)).toBe('1,23,45,678.90')
    expect(formatPaise(5)).toBe('0.05')
    expect(formatRupees(45075)).toBe('₹450.75')
    expect(formatRupees(-1230)).toBe('-₹12.30')
  })
  it('formats quantities without trailing zeros', () => {
    expect(formatQty(2500)).toBe('2.5')
    expect(formatQty(3000)).toBe('3')
    expect(formatQty(125)).toBe('0.125')
  })
})

describe('rounding', () => {
  it('rounds half away from zero', () => {
    expect(divRound(5, 10)).toBe(1)
    expect(divRound(4, 10)).toBe(0)
    expect(divRound(-5, 10)).toBe(-1)
    expect(divRound(15, 10)).toBe(2)
  })
  it('computes line amounts and percentages exactly', () => {
    expect(lineAmount(45075, 3000)).toBe(135225) // 3 × ₹450.75
    expect(lineAmount(9999, 2500)).toBe(24998) // 2.5 × ₹99.99 = ₹249.975 → ₹249.98
    expect(percentOf(1000000, 1800)).toBe(180000) // 18% of ₹10,000
    expect(percentOf(333, 1000)).toBe(33) // 10% of ₹3.33 = 33.3 paise → 33
  })
  it('rounds the bill to the nearest rupee', () => {
    expect(roundToRupee(130225)).toEqual({ totalPaise: 130200, roundOffPaise: -25 })
    expect(roundToRupee(130250)).toEqual({ totalPaise: 130300, roundOffPaise: 50 })
    expect(roundToRupee(130275)).toEqual({ totalPaise: 130300, roundOffPaise: 25 })
    expect(roundToRupee(130200)).toEqual({ totalPaise: 130200, roundOffPaise: 0 })
  })
  it('never drifts like floating point', () => {
    // 0.1 + 0.2 in floating point is 0.30000000000000004
    expect(rupeesToPaise('0.1') + rupeesToPaise('0.2')).toBe(rupeesToPaise('0.3'))
  })
})

describe('amount in words', () => {
  it('uses lakh and crore', () => {
    expect(numberToIndianWords(0)).toBe('Zero')
    expect(numberToIndianWords(11800)).toBe('Eleven Thousand Eight Hundred')
    expect(numberToIndianWords(125000)).toBe('One Lakh Twenty Five Thousand')
    expect(numberToIndianWords(10203040)).toBe('One Crore Two Lakh Three Thousand Forty')
  })
  it('writes bills the shop way', () => {
    expect(amountInWords(1180000)).toBe('Eleven Thousand Eight Hundred Rupees Only')
    expect(amountInWords(130225)).toBe('One Thousand Three Hundred Two Rupees and Twenty Five Paise Only')
    expect(amountInWords(100)).toBe('One Rupee Only')
    expect(amountInWords(50)).toBe('Zero Rupees and Fifty Paise Only')
  })
})
