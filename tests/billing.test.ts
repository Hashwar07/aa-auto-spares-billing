import { describe, expect, it } from 'vitest'
import { allocateProportionally, calculateBill } from '@shared/billing'
import { calculatePurchaseLine, weightedAverageCost, assertStockAvailable, costOfSale } from '../src/main/core/costing'
import { financialYearOf, formatDocNumber } from '../src/main/core/financial-year'

describe('composition bill (Bill of Supply)', () => {
  it('matches the SRS example: 3 × ₹450.75 less ₹50 → ₹1,302.00', () => {
    const r = calculateBill({
      scheme: 'composition',
      roundOffToRupee: true,
      lines: [{ qtyMilli: 3000, ratePaise: 45075, discount: { kind: 'amount', paise: 5000 } }]
    })
    expect(r.subtotalPaise).toBe(135225)
    expect(r.lineDiscountPaise).toBe(5000)
    expect(r.beforeRoundOffPaise).toBe(130225)
    expect(r.roundOffPaise).toBe(-25)
    expect(r.totalPaise).toBe(130200)
    expect(r.taxPaise).toBe(0)
  })

  it('charges no GST under composition even if a rate is set', () => {
    const r = calculateBill({
      scheme: 'composition',
      roundOffToRupee: false,
      lines: [{ qtyMilli: 1000, ratePaise: 1000000, gstRateBp: 1800 }]
    })
    expect(r.taxPaise).toBe(0)
    expect(r.totalPaise).toBe(1000000)
  })

  it('applies percent line discounts and a bill discount spread over lines', () => {
    const r = calculateBill({
      scheme: 'composition',
      roundOffToRupee: true,
      lines: [
        { qtyMilli: 2000, ratePaise: 50000, discount: { kind: 'percent', bp: 1000 } }, // 1000 − 100 = 900
        { qtyMilli: 1000, ratePaise: 30000 } // 300
      ],
      billDiscount: { kind: 'amount', paise: 10000 } // ₹100 over ₹1,200
    })
    expect(r.lines[0].netPaise + r.lines[1].netPaise).toBe(110000)
    expect(r.lines[0].billDiscountSharePaise).toBe(7500)
    expect(r.lines[1].billDiscountSharePaise).toBe(2500)
    expect(r.totalPaise).toBe(110000)
  })

  it('rejects bad input', () => {
    expect(() => calculateBill({ scheme: 'composition', roundOffToRupee: true, lines: [] })).toThrow(/at least one/)
    expect(() =>
      calculateBill({ scheme: 'composition', roundOffToRupee: true, lines: [{ qtyMilli: 0, ratePaise: 100 }] })
    ).toThrow(/quantity/)
    expect(() =>
      calculateBill({
        scheme: 'composition',
        roundOffToRupee: true,
        lines: [{ qtyMilli: 1000, ratePaise: 100, discount: { kind: 'amount', paise: 200 } }]
      })
    ).toThrow(/more than the amount/)
    expect(() =>
      calculateBill({
        scheme: 'composition',
        roundOffToRupee: true,
        lines: [{ qtyMilli: 1000, ratePaise: 100 }],
        billDiscount: { kind: 'percent', bp: 10001 }
      })
    ).toThrow(/between 0% and 100%/)
  })
})

describe('regular scheme (switched off for now, tested for later)', () => {
  it('adds CGST + SGST on top: ₹10,000 at 18% → ₹11,800', () => {
    const r = calculateBill({
      scheme: 'regular',
      roundOffToRupee: true,
      lines: [{ qtyMilli: 1000, ratePaise: 1000000, gstRateBp: 1800 }]
    })
    expect(r.lines[0].cgstPaise).toBe(90000)
    expect(r.lines[0].sgstPaise).toBe(90000)
    expect(r.totalPaise).toBe(1180000)
  })
  it('splits GST out of an inclusive price: ₹1,180 at 18% → ₹1,000 + ₹90 + ₹90', () => {
    const r = calculateBill({
      scheme: 'regular',
      roundOffToRupee: true,
      lines: [{ qtyMilli: 1000, ratePaise: 118000, gstRateBp: 1800, priceIncludesGst: true }]
    })
    expect(r.lines[0].taxablePaise).toBe(100000)
    expect(r.lines[0].cgstPaise + r.lines[0].sgstPaise).toBe(18000)
    expect(r.totalPaise).toBe(118000)
  })
})

describe('allocateProportionally', () => {
  it('always adds up exactly', () => {
    const parts = allocateProportionally(100, [1, 1, 1])
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100)
    expect(parts).toEqual([34, 33, 33])
    expect(allocateProportionally(0, [5, 5])).toEqual([0, 0])
  })
})

describe('purchase cost and weighted average', () => {
  it('includes GST in cost under composition (no input credit)', () => {
    const r = calculatePurchaseLine({ qtyMilli: 10000, ratePaise: 50000, gstRateBp: 1800 }, 'composition')
    expect(r.taxablePaise).toBe(500000)
    expect(r.gstPaise).toBe(90000)
    expect(r.lineCostPaise).toBe(590000)
    expect(r.unitCostPaise).toBe(59000)
  })
  it('uses the full amount for a bill without GST', () => {
    const r = calculatePurchaseLine({ qtyMilli: 4000, ratePaise: 12500, gstRateBp: 0 }, 'composition')
    expect(r.lineCostPaise).toBe(50000)
    expect(r.unitCostPaise).toBe(12500)
  })
  it('excludes GST from cost under regular scheme', () => {
    const r = calculatePurchaseLine({ qtyMilli: 1000, ratePaise: 100000, gstRateBp: 1800 }, 'regular')
    expect(r.lineCostPaise).toBe(100000)
  })
  it('averages cost: 10 at ₹500 then 10 at ₹600 → ₹550', () => {
    expect(weightedAverageCost(10000, 50000, 10000, 600000)).toBe(55000)
  })
  it('takes the new cost when stock was zero', () => {
    expect(weightedAverageCost(0, 50000, 5000, 300000)).toBe(60000)
  })
  it('costs a sale from the average', () => {
    expect(costOfSale(55000, 2000)).toBe(110000)
  })
})

describe('stock rule', () => {
  it('blocks selling more than in stock', () => {
    expect(() => assertStockAvailable('V-belt A42', 2000, 3000)).toThrow(/available 2, requested 3/)
    expect(() => assertStockAvailable('V-belt A42', 3000, 3000)).not.toThrow()
  })
})

describe('financial year numbering', () => {
  it('finds the financial year', () => {
    expect(financialYearOf('2026-12-09').label).toBe('2026-27')
    expect(financialYearOf('2027-03-31').label).toBe('2026-27')
    expect(financialYearOf('2027-04-01').label).toBe('2027-28')
    expect(financialYearOf('2026-04-01')).toEqual({ label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' })
  })
  it('formats numbers within 16 characters', () => {
    expect(formatDocNumber('BOS', '2026-27', 1)).toBe('BOS/2026-27/0001')
    expect(formatDocNumber('QT', '2026-27', 42)).toBe('QT/2026-27/0042')
    expect(formatDocNumber('BOS', '2026-27', 9999)).toBe('BOS/2026-27/9999')
    expect(formatDocNumber('BOS', '2026-27', 10000)).toBe('BOS/26-27/10000')
    expect(() => formatDocNumber('BOS', '2026-27', 1000000)).toThrow(/16 characters/)
  })
  it('rejects impossible dates', () => {
    expect(() => financialYearOf('2026-02-30')).toThrow()
  })
})
