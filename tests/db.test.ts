import { mkdtempSync, readdirSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { openDb, type AppDb } from '../src/main/db/client'
import { stockMovement } from '../src/main/db/schema'
import { takeNextNumber } from '../src/main/services/numbering'
import { authStatus, createSession, login, resetPassword, setupOwner } from '../src/main/services/auth'
import { getSettings, updateSettings } from '../src/main/services/settings'
import {
  createBrand,
  createCategory,
  createProduct,
  listProducts,
  listUnits,
  setProductActive,
  updateProduct
} from '../src/main/services/products'
import { backupNow, listBackups } from '../src/main/services/backup'
import type { ProductCreateInput } from '@shared/api'

const migrationsFolder = resolve(__dirname, '../src/main/db/migrations')

let db: AppDb
beforeEach(() => {
  db = openDb({ filename: ':memory:', migrationsFolder })
})
afterEach(() => db.$client.close())

function nos(): number {
  return listUnits(db).find((u) => u.name === 'Nos')!.id
}

function sampleProduct(over: Partial<ProductCreateInput> = {}): ProductCreateInput {
  return {
    name: 'V-belt A42',
    partNo: 'A42',
    modelNo: '',
    categoryId: null,
    brandId: null,
    unitId: nos(),
    hsn: '4010',
    purchasePricePaise: 18000,
    sellingPricePaise: 25000,
    lowStockMilli: 5000,
    trackSerial: false,
    warrantyMonths: 0,
    specs: '',
    openingStockMilli: 0,
    openingUnitCostPaise: 0,
    ...over
  }
}

describe('new database', () => {
  it('creates all 29 tables and default rows', () => {
    const tables = db.$client
      .prepare("select name from sqlite_master where type='table' and name not like 'sqlite_%' and name not like '__drizzle%'")
      .all()
    expect(tables).toHaveLength(29)
    expect(getSettings(db).shopName).toBe('AA Auto Spares')
    expect(getSettings(db).gstScheme).toBe('composition')
    expect(listUnits(db).map((u) => u.name)).toContain('Nos')
  })

  it('can be opened twice without duplicating defaults', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aas-'))
    const file = join(dir, 'shop.db')
    openDb({ filename: file, migrationsFolder }).$client.close()
    const again = openDb({ filename: file, migrationsFolder })
    expect(listUnits(again)).toHaveLength(7)
    again.$client.close()
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('numbering', () => {
  it('runs in sequence and restarts every April', () => {
    expect(takeNextNumber(db, 'BOS', '2026-12-09')).toBe('BOS/2026-27/0001')
    expect(takeNextNumber(db, 'BOS', '2027-03-31')).toBe('BOS/2026-27/0002')
    expect(takeNextNumber(db, 'QT', '2026-12-09')).toBe('QT/2026-27/0001')
    expect(takeNextNumber(db, 'BOS', '2027-04-01')).toBe('BOS/2027-28/0001')
  })

  it('does not use up a number when the save fails', () => {
    expect(() =>
      db.transaction((tx) => {
        takeNextNumber(tx, 'BOS', '2026-12-09')
        throw new Error('power cut')
      })
    ).toThrow('power cut')
    expect(takeNextNumber(db, 'BOS', '2026-12-09')).toBe('BOS/2026-27/0001')
  })
})

describe('owner login', () => {
  it('sets up, logs in, and resets with the recovery key', () => {
    const session = createSession()
    expect(authStatus(db, session)).toMatchObject({ hasOwner: false, loggedIn: false })
    const { recoveryKey } = setupOwner(db, session, { username: 'owner', password: 'secret1', shopName: 'AA Auto Spares' })
    expect(recoveryKey).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    expect(authStatus(db, session).loggedIn).toBe(true)

    const fresh = createSession()
    expect(() => login(db, fresh, 'owner', 'wrong')).toThrow(/Wrong/)
    expect(login(db, fresh, 'OWNER', 'secret1').loggedIn).toBe(true)

    expect(() => resetPassword(db, { recoveryKey: 'AAAA-BBBB-CCCC-DDDD', newPassword: 'newpass' })).toThrow(/does not match/)
    resetPassword(db, { recoveryKey: recoveryKey.toLowerCase(), newPassword: 'newpass' })
    expect(login(db, createSession(), 'owner', 'newpass').loggedIn).toBe(true)
  })

  it('allows only one owner and a 6+ character password', () => {
    const s = createSession()
    expect(() => setupOwner(db, s, { username: 'o', password: '123', shopName: '' })).toThrow(/at least 6/)
    setupOwner(db, s, { username: 'o', password: '123456', shopName: '' })
    expect(() => setupOwner(db, s, { username: 'x', password: '123456', shopName: '' })).toThrow(/already/)
  })
})

describe('settings', () => {
  it('validates GSTIN and saves changes', () => {
    const s = getSettings(db)
    expect(() => updateSettings(db, { ...s, gstin: 'BADGSTIN' })).toThrow()
    const saved = updateSettings(db, { ...s, gstin: '33abcde1234f1z5', phone: '98400 00000' })
    expect(saved.gstin).toBe('33ABCDE1234F1Z5')
    expect(saved.phone).toBe('98400 00000')
  })
})

describe('products', () => {
  it('creates a product with opening stock and a stock movement', () => {
    const p = createProduct(db, sampleProduct({ openingStockMilli: 10000, openingUnitCostPaise: 18000 }))
    expect(p.stockMilli).toBe(10000)
    expect(p.avgCostPaise).toBe(18000)
    const moves = db.select().from(stockMovement).all()
    expect(moves).toHaveLength(1)
    expect(moves[0]).toMatchObject({ docType: 'opening', qtyChangeMilli: 10000, balanceAfterMilli: 10000 })
  })

  it('searches by name, part number and brand', () => {
    const b = createBrand(db, 'Fenner')
    createProduct(db, sampleProduct({ brandId: b.id }))
    createProduct(db, sampleProduct({ name: 'Ball bearing 6205', partNo: '6205', hsn: '8482' }))
    expect(listProducts(db, { search: 'a42' })).toHaveLength(1)
    expect(listProducts(db, { search: 'fenner' })).toHaveLength(1)
    expect(listProducts(db, { search: 'bearing' })).toHaveLength(1)
    expect(listProducts(db, { search: '100%' })).toHaveLength(0)
  })

  it('blocks duplicate part numbers for the same brand', () => {
    createProduct(db, sampleProduct())
    expect(() => createProduct(db, sampleProduct({ name: 'Other' }))).toThrow(/already exists/)
  })

  it('blocks fractional quantities for whole-number units', () => {
    expect(() => createProduct(db, sampleProduct({ openingStockMilli: 2500, openingUnitCostPaise: 100 }))).toThrow(
      /whole number/
    )
  })

  it('never deletes; deactivates and hides from the default list', () => {
    const p = createProduct(db, sampleProduct())
    setProductActive(db, p.id, false)
    expect(listProducts(db)).toHaveLength(0)
    expect(listProducts(db, { includeInactive: true })).toHaveLength(1)
  })

  it('does not let an edit change stock', () => {
    const p = createProduct(db, sampleProduct({ openingStockMilli: 3000, openingUnitCostPaise: 18000 }))
    const { openingStockMilli: _a, openingUnitCostPaise: _b, ...input } = sampleProduct()
    const updated = updateProduct(db, p.id, { ...input, sellingPricePaise: 27500 })
    expect(updated.sellingPricePaise).toBe(27500)
    expect(updated.stockMilli).toBe(3000)
  })

  it('rejects duplicate categories regardless of case', () => {
    createCategory(db, 'Belts')
    expect(() => createCategory(db, 'belts')).toThrow(/already exists/)
  })
})

describe('backup', () => {
  it('writes a readable copy of the database and logs it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aas-bk-'))
    createProduct(db, sampleProduct())
    const made = await backupNow(db, [join(dir, 'a'), join(dir, 'b')], 'manual')
    expect(made).toHaveLength(2)
    const copy = new Database(made[0].filePath, { readonly: true })
    expect(copy.prepare('select count(*) as n from product').get()).toEqual({ n: 1 })
    copy.close()
    expect(listBackups(db)).toHaveLength(2)
    expect(readdirSync(join(dir, 'a'))).toHaveLength(1)
    rmSync(dir, { recursive: true, force: true })
  })
})
