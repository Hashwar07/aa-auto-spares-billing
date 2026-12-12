import { resolve } from 'path'
import { writeFileSync } from 'fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type AppDb } from '../src/main/db/client'
import { createProduct, listUnits } from '../src/main/services/products'
import { createParty } from '../src/main/services/parties'
import { cancelSale, saveSale } from '../src/main/services/sales'
import { updateSettings, getSettings } from '../src/main/services/settings'
import { billFileName, billHtml, COMPOSITION_DECLARATION } from '../src/main/print/billTemplate'

const migrationsFolder = resolve(__dirname, '../src/main/db/migrations')
let db: AppDb

beforeEach(() => {
  db = openDb({ filename: ':memory:', migrationsFolder })
  updateSettings(db, {
    ...getSettings(db),
    addressLine1: '12, Main Road, Gandhipuram',
    city: 'Coimbatore',
    pincode: '641012',
    phone: '98400 12345'
  })
})
afterEach(() => db.$client.close())

function sampleBill() {
  const unitId = listUnits(db).find((u) => u.name === 'Nos')!.id
  const base = {
    modelNo: '',
    categoryId: null,
    brandId: null,
    unitId,
    purchasePricePaise: 10000,
    lowStockMilli: 0,
    trackSerial: false,
    warrantyMonths: 0,
    specs: '',
    openingStockMilli: 10000,
    openingUnitCostPaise: 10000
  }
  const belt = createProduct(db, { ...base, name: 'V-belt A42 <Fenner>', partNo: 'A42', hsn: '4010', sellingPricePaise: 25000 })
  const brg = createProduct(db, { ...base, name: 'Ball bearing 6205-2RS', partNo: '6205', hsn: '', sellingPricePaise: 32050 })
  const c = createParty(db, 'customer', { name: 'Murugan Garage', phone: '9840000002', address: 'Avinashi Road, Coimbatore', gstin: '', openingBalancePaise: 0 })
  return saveSale(db, {
    idempotencyKey: 'bill-test-0001',
    draftId: null,
    customerId: c.id,
    billDate: '2026-12-12',
    lines: [
      { productId: belt.id, qtyMilli: 3000, ratePaise: 45075, discount: { kind: 'amount', paise: 5000 }, serialIds: [] },
      { productId: brg.id, qtyMilli: 2000, ratePaise: 32050, discount: null, serialIds: [] }
    ],
    billDiscount: null,
    notes: '',
    payment: { amountPaise: 100000, mode: 'cash', reference: '' },
    finalize: true
  })
}

describe('Bill of Supply print', () => {
  it('carries the composition declaration, number, words and balance', () => {
    const s = sampleBill()
    const html = billHtml(s)
    expect(html).toContain(COMPOSITION_DECLARATION)
    expect(html).toContain('BILL OF SUPPLY')
    expect(html).not.toContain('TAX INVOICE')
    expect(html).toContain('BOS/2026-27/0001')
    expect(html).toContain('12-12-2026')
    expect(s.totalPaise).toBe(194300) // 1352.25 − 50 + 641 = 1943.25 → 1943.00
    expect(html).toContain('One Thousand Nine Hundred Forty Three Rupees Only')
    expect(html).toContain('Balance due')
    expect(html).toContain('943.00')
    expect(html).toContain('V-belt A42 &lt;Fenner&gt;') // escaped
    expect(billFileName(s)).toBe('BOS-2026-27-0001.pdf')
    if (process.env.WRITE_BILL_HTML) writeFileSync(process.env.WRITE_BILL_HTML, html)
  })

  it('stamps cancelled bills', () => {
    const s = sampleBill()
    const html = billHtml(cancelSale(db, s.id, 'Wrong customer'))
    expect(html).toContain('CANCELLED')
    expect(html).toContain('Wrong customer')
  })
})
