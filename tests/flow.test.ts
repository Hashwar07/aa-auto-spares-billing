import { resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type AppDb } from '../src/main/db/client'
import { createProduct, getProduct, listUnits } from '../src/main/services/products'
import { createParty, getParty, partyLedger, walkInCustomerId } from '../src/main/services/parties'
import { cancelPurchase, createPurchase } from '../src/main/services/purchases'
import { cancelSale, deleteDraft, getSale, listSales, saveSale } from '../src/main/services/sales'
import { recordPayment } from '../src/main/services/payments'
import { adjustStock, listMovements, listSerials } from '../src/main/services/stock'
import { getDashboard } from '../src/main/services/dashboard'
import type { ProductCreateInput, PurchaseInput, SaleInput } from '@shared/api'

const migrationsFolder = resolve(__dirname, '../src/main/db/migrations')
const DAY = '2026-12-12'

let db: AppDb
let keySeq = 0
const key = () => `test-key-${++keySeq}-xxxxxxxx`

beforeEach(() => {
  db = openDb({ filename: ':memory:', migrationsFolder })
})
afterEach(() => db.$client.close())

function unitId(name = 'Nos'): number {
  return listUnits(db).find((u) => u.name === name)!.id
}

function product(over: Partial<ProductCreateInput> = {}) {
  return createProduct(db, {
    name: 'V-belt A42',
    partNo: 'A42',
    modelNo: '',
    categoryId: null,
    brandId: null,
    unitId: unitId(),
    hsn: '',
    purchasePricePaise: 18000,
    sellingPricePaise: 25000,
    lowStockMilli: 0,
    trackSerial: false,
    warrantyMonths: 0,
    specs: '',
    openingStockMilli: 0,
    openingUnitCostPaise: 0,
    ...over
  })
}

const vendor = () => createParty(db, 'vendor', { name: 'Sri Ganesh Traders', phone: '9840000001', address: 'Chennai', gstin: '', openingBalancePaise: 0 })
const customer = (name = 'Murugan Garage', phone = '9840000002') =>
  createParty(db, 'customer', { name, phone, address: 'Coimbatore', gstin: '', openingBalancePaise: 0 })

function purchase(vendorId: number, lines: PurchaseInput['lines'], over: Partial<PurchaseInput> = {}) {
  return createPurchase(db, {
    idempotencyKey: key(),
    vendorId,
    vendorBillNo: '',
    vendorBillDate: DAY,
    hasGst: true,
    lines,
    otherChargesPaise: 0,
    roundOff: true,
    notes: '',
    payment: null,
    ...over
  })
}

function bill(customerId: number, lines: SaleInput['lines'], over: Partial<SaleInput> = {}) {
  return saveSale(db, {
    idempotencyKey: key(),
    draftId: null,
    customerId,
    billDate: DAY,
    lines,
    billDiscount: null,
    notes: '',
    payment: null,
    finalize: true,
    ...over
  })
}

describe('purchase → stock → bill → payment', () => {
  it('runs the full cycle with correct cost, stock, numbers and balances', () => {
    const v = vendor()
    const c = customer()
    const belt = product()

    // 10 belts at ₹180 + 18% GST + ₹100 transport, ₹1,000 paid now
    const pur = purchase(v.id, [{ productId: belt.id, qtyMilli: 10000, ratePaise: 18000, gstRateBp: 1800, serials: [] }], {
      otherChargesPaise: 10000,
      vendorBillNo: 'SGT/552',
      payment: { amountPaise: 100000, mode: 'cash', reference: '' }
    })
    expect(pur.number).toBe('PUR/2026-27/0001')
    expect(pur.subtotalPaise).toBe(180000)
    expect(pur.gstPaise).toBe(32400)
    expect(pur.totalPaise).toBe(222400)
    expect(pur.paidPaise).toBe(100000)
    expect(pur.lines[0].lineCostPaise).toBe(222400) // GST and transport are cost under composition
    expect(getProduct(db, belt.id)).toMatchObject({ stockMilli: 10000, avgCostPaise: 22240, purchasePricePaise: 18000 })
    expect(getParty(db, 'vendor', v.id).balancePaise).toBe(122400)

    // 10 more at ₹200, no GST bill → average ₹211.20
    purchase(v.id, [{ productId: belt.id, qtyMilli: 10000, ratePaise: 20000, gstRateBp: 1800, serials: [] }], { hasGst: false })
    expect(getProduct(db, belt.id).avgCostPaise).toBe(21120)

    // Sell 3 at ₹250 less 10%, ₹500 received now
    const s = bill(c.id, [{ productId: belt.id, qtyMilli: 3000, ratePaise: 25000, discount: { kind: 'percent', bp: 1000 }, serialIds: [] }], {
      payment: { amountPaise: 50000, mode: 'upi', reference: 'UPI123' }
    })
    expect(s.number).toBe('BOS/2026-27/0001')
    expect(s.status).toBe('final')
    expect(s.totalPaise).toBe(67500)
    expect(s.paidPaise).toBe(50000)
    expect(s.lines[0].costPaise).toBe(63360)
    expect(s.customer.name).toBe('Murugan Garage')
    expect(s.shop.shopName).toBe('AA Auto Spares')
    expect(getProduct(db, belt.id).stockMilli).toBe(17000)
    expect(getParty(db, 'customer', c.id).balancePaise).toBe(17500)

    // Customer pays the rest later
    recordPayment(db, { partyType: 'customer', partyId: c.id, amountPaise: 17500, mode: 'cash', reference: '', paymentDate: DAY, notes: '' })
    expect(getParty(db, 'customer', c.id).balancePaise).toBe(0)
    expect(getSale(db, s.id).paidPaise).toBe(67500)

    const ledger = partyLedger(db, 'customer', c.id)
    expect(ledger.entries.map((e) => [e.kind, e.chargePaise, e.paidPaise, e.balancePaise])).toEqual([
      ['sale', 67500, 0, 67500],
      ['payment', 0, 50000, 17500],
      ['payment', 0, 17500, 0]
    ])

    const dash = getDashboard(db, DAY)
    expect(dash.todaySalesPaise).toBe(67500)
    expect(dash.todayBills).toBe(1)
    expect(dash.monthProfitPaise).toBe(67500 - 63360)
    expect(dash.payablePaise).toBe(122400 + 200000)
    expect(dash.receivablePaise).toBe(0)
  })

  it('makes the cash customer pay in full', () => {
    const belt = product({ openingStockMilli: 5000, openingUnitCostPaise: 18000 })
    const walkIn = walkInCustomerId(db)
    const line = [{ productId: belt.id, qtyMilli: 1000, ratePaise: 25000, discount: null, serialIds: [] }]
    expect(() => bill(walkIn, line)).toThrow(/full amount/)
    const ok = bill(walkIn, line, { payment: { amountPaise: 25000, mode: 'cash', reference: '' } })
    expect(ok.paidPaise).toBe(25000)
  })

  it('blocks selling more than the stock, counting all lines of the product', () => {
    const c = customer()
    const belt = product({ openingStockMilli: 2000, openingUnitCostPaise: 18000 })
    const l = { productId: belt.id, qtyMilli: 2000, ratePaise: 25000, discount: null, serialIds: [] }
    expect(() => bill(c.id, [l, { ...l, qtyMilli: 1000 }])).toThrow(/available 2, requested 3/)
    expect(getProduct(db, belt.id).stockMilli).toBe(2000)
    expect(listSales(db)).toHaveLength(0)
  })

  it('does not create a second bill on a double click', () => {
    const c = customer()
    const belt = product({ openingStockMilli: 5000, openingUnitCostPaise: 18000 })
    const input: SaleInput = {
      idempotencyKey: 'same-key-12345',
      draftId: null,
      customerId: c.id,
      billDate: DAY,
      lines: [{ productId: belt.id, qtyMilli: 1000, ratePaise: 25000, discount: null, serialIds: [] }],
      billDiscount: null,
      notes: '',
      payment: null,
      finalize: true
    }
    const a = saveSale(db, input)
    const b = saveSale(db, input)
    expect(b.id).toBe(a.id)
    expect(getProduct(db, belt.id).stockMilli).toBe(4000)
  })

  it('saves drafts without touching stock, then finalizes', () => {
    const c = customer()
    const belt = product({ openingStockMilli: 5000, openingUnitCostPaise: 18000 })
    const line = { productId: belt.id, qtyMilli: 1000, ratePaise: 25000, discount: null, serialIds: [] }
    const d = bill(c.id, [line], { finalize: false })
    expect(d).toMatchObject({ status: 'draft', number: null, totalPaise: 25000 })
    expect(getProduct(db, belt.id).stockMilli).toBe(5000)

    const edited = bill(c.id, [{ ...line, qtyMilli: 2000 }], { draftId: d.id, finalize: false })
    expect(edited.id).toBe(d.id)
    expect(edited.totalPaise).toBe(50000)

    const fin = bill(c.id, [{ ...line, qtyMilli: 2000 }], { draftId: d.id })
    expect(fin).toMatchObject({ id: d.id, status: 'final', number: 'BOS/2026-27/0001' })
    expect(getProduct(db, belt.id).stockMilli).toBe(3000)
    expect(() => bill(c.id, [line], { draftId: d.id, finalize: false })).toThrow(/Only draft/)

    const d2 = bill(c.id, [line], { finalize: false })
    deleteDraft(db, d2.id)
    expect(() => getSale(db, d2.id)).toThrow(/not found/)
    expect(() => deleteDraft(db, fin.id)).toThrow(/Only drafts/)
  })

  it('cancels a bill: stock returns, numbers are kept, payment becomes credit', () => {
    const c = customer()
    const belt = product({ openingStockMilli: 5000, openingUnitCostPaise: 18000 })
    const s = bill(c.id, [{ productId: belt.id, qtyMilli: 2000, ratePaise: 25000, discount: null, serialIds: [] }], {
      payment: { amountPaise: 20000, mode: 'cash', reference: '' }
    })
    expect(() => cancelSale(db, s.id, '')).toThrow(/reason/)
    const x = cancelSale(db, s.id, 'Wrong item billed')
    expect(x.status).toBe('cancelled')
    expect(x.number).toBe('BOS/2026-27/0001')
    expect(getProduct(db, belt.id)).toMatchObject({ stockMilli: 5000, avgCostPaise: 18000 })
    expect(getParty(db, 'customer', c.id).balancePaise).toBe(-20000)
    expect(() => cancelSale(db, s.id, 'again')).toThrow(/Only a final/)
    // the next bill takes the next number; cancelled numbers are never reused
    const n = bill(c.id, [{ productId: belt.id, qtyMilli: 1000, ratePaise: 25000, discount: null, serialIds: [] }])
    expect(n.number).toBe('BOS/2026-27/0002')
  })

  it('settles the oldest dues first', () => {
    const c = createParty(db, 'customer', { name: 'Ravi', phone: '', address: '', gstin: '', openingBalancePaise: 10000 })
    const belt = product({ openingStockMilli: 10000, openingUnitCostPaise: 18000 })
    const l = { productId: belt.id, qtyMilli: 1000, ratePaise: 25000, discount: null, serialIds: [] }
    const first = bill(c.id, [l], { billDate: '2026-12-01' })
    const second = bill(c.id, [l], { billDate: '2026-12-05' })
    recordPayment(db, { partyType: 'customer', partyId: c.id, amountPaise: 40000, mode: 'cash', reference: '', paymentDate: DAY, notes: '' })
    expect(getSale(db, first.id).paidPaise).toBe(25000) // opening ₹100 first, then ₹250 bill
    expect(getSale(db, second.id).paidPaise).toBe(5000)
    expect(getParty(db, 'customer', c.id).balancePaise).toBe(20000)
  })

  it('cancels a purchase only while its stock is in the shop', () => {
    const v = vendor()
    const c = customer()
    const belt = product()
    const p1 = purchase(v.id, [{ productId: belt.id, qtyMilli: 10000, ratePaise: 20000, gstRateBp: 0, serials: [] }], { hasGst: false })
    const p2 = purchase(v.id, [{ productId: belt.id, qtyMilli: 10000, ratePaise: 30000, gstRateBp: 0, serials: [] }], { hasGst: false })
    expect(getProduct(db, belt.id).avgCostPaise).toBe(25000)
    cancelPurchase(db, p2.id, 'Entered twice')
    expect(getProduct(db, belt.id)).toMatchObject({ stockMilli: 10000, avgCostPaise: 20000 })
    bill(c.id, [{ productId: belt.id, qtyMilli: 6000, ratePaise: 30000, discount: null, serialIds: [] }])
    expect(() => cancelPurchase(db, p1.id, 'Mistake')).toThrow(/Not enough stock/)
  })

  it('rejects the same vendor bill number twice', () => {
    const v = vendor()
    const belt = product()
    const line = [{ productId: belt.id, qtyMilli: 1000, ratePaise: 100, gstRateBp: 0, serials: [] }]
    purchase(v.id, line, { vendorBillNo: 'INV-9' })
    expect(() => purchase(v.id, line, { vendorBillNo: 'inv-9' })).toThrow(/already entered/)
  })
})

describe('serial numbers and warranty', () => {
  it('records serials on purchase and marks them sold with warranty', () => {
    const v = vendor()
    const c = customer()
    const motor = product({ name: 'Electric motor 2 HP', partNo: 'EM2', trackSerial: true, warrantyMonths: 12, sellingPricePaise: 900000 })
    const line = { productId: motor.id, qtyMilli: 2000, ratePaise: 700000, gstRateBp: 1800, serials: ['M-001', 'M-002'] }
    expect(() => purchase(v.id, [{ ...line, serials: ['M-001'] }])).toThrow(/needs 2 serial/)
    expect(() => purchase(v.id, [{ ...line, serials: ['M-001', 'm-001'] }])).toThrow(/entered twice/)
    purchase(v.id, [line])
    expect(() => purchase(v.id, [{ ...line, serials: ['M-002', 'M-003'] }])).toThrow(/already exists/)

    const inStock = listSerials(db, motor.id, 'in_stock')
    expect(inStock.map((s) => s.serialNo)).toEqual(['M-001', 'M-002'])

    const saleLine = { productId: motor.id, qtyMilli: 1000, ratePaise: 900000, discount: null, serialIds: [] as number[] }
    expect(() => bill(c.id, [saleLine])).toThrow(/choose 1 serial/)
    const s = bill(c.id, [{ ...saleLine, serialIds: [inStock[1].id] }], { billDate: '2026-01-31' })
    expect(s.lines[0].serials.map((x) => x.serialNo)).toEqual(['M-002'])
    const warranty = db.$client.prepare('SELECT warranty_until AS w, status FROM serial_number WHERE id = ?').get(inStock[1].id)
    expect(warranty).toEqual({ w: '2027-01-31', status: 'sold' })
    expect(() => bill(c.id, [{ ...saleLine, serialIds: [inStock[1].id] }])).toThrow(/not in stock/)

    cancelSale(db, s.id, 'Customer changed mind')
    expect(listSerials(db, motor.id, 'in_stock')).toHaveLength(2)
  })
})

describe('stock adjustment', () => {
  it('records every change and blocks going negative', () => {
    const belt = product({ openingStockMilli: 5000, openingUnitCostPaise: 18000 })
    expect(() => adjustStock(db, { productId: belt.id, qtyChangeMilli: -6000, unitCostPaise: null, reason: 'Damaged' })).toThrow(
      /Not enough stock/
    )
    expect(() => adjustStock(db, { productId: belt.id, qtyChangeMilli: -1000, unitCostPaise: null, reason: '' })).toThrow(/reason/)
    adjustStock(db, { productId: belt.id, qtyChangeMilli: -1000, unitCostPaise: null, reason: 'Damaged in rain' })
    adjustStock(db, { productId: belt.id, qtyChangeMilli: 2000, unitCostPaise: 21000, reason: 'Found in godown' })
    const p = getProduct(db, belt.id)
    expect(p.stockMilli).toBe(6000)
    expect(p.avgCostPaise).toBe(19000) // (4 × 180 + 2 × 210) / 6
    const moves = listMovements(db, belt.id)
    expect(moves.map((m) => [m.docType, m.qtyChangeMilli, m.balanceAfterMilli])).toEqual([
      ['adjustment', 2000, 6000],
      ['adjustment', -1000, 4000],
      ['opening', 5000, 5000]
    ])
  })
})
