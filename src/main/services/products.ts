import { and, asc, eq, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDb } from '../db/client'
import { auditLog, brand, category, product, stockMovement, unit } from '../db/schema'
import { todayLocal } from '../core/financial-year'
import type { NamedItem, ProductCreateInput, ProductDto, ProductInput, ProductListQuery, UnitItem } from '@shared/api'

const paise = z.number().int().min(0, 'Amount cannot be negative')
const milli = z.number().int().min(0, 'Quantity cannot be negative')

export const productSchema = z.object({
  name: z.string().trim().min(1, 'Enter the product name').max(120),
  partNo: z.string().trim().max(60),
  modelNo: z.string().trim().max(60),
  categoryId: z.number().int().positive().nullable(),
  brandId: z.number().int().positive().nullable(),
  unitId: z.number().int().positive('Choose a unit'),
  hsn: z
    .string()
    .trim()
    .regex(/^(\d{4}|\d{6}|\d{8})?$/, 'HSN is 4, 6 or 8 digits'),
  purchasePricePaise: paise,
  sellingPricePaise: paise,
  lowStockMilli: milli,
  trackSerial: z.boolean(),
  warrantyMonths: z.number().int().min(0).max(120),
  specs: z.string().trim().max(1000)
})

export const productCreateSchema = productSchema.extend({
  openingStockMilli: milli,
  openingUnitCostPaise: paise
})

export class ProductError extends Error {}

// ---------------------------------------------------------------------------
// Categories, brands, units
// ---------------------------------------------------------------------------

export function listCategories(db: AppDb): NamedItem[] {
  return db
    .select({ id: category.id, name: category.name, isActive: category.isActive })
    .from(category)
    .orderBy(asc(category.name))
    .all()
}

export function listBrands(db: AppDb): NamedItem[] {
  return db.select({ id: brand.id, name: brand.name, isActive: brand.isActive }).from(brand).orderBy(asc(brand.name)).all()
}

export function listUnits(db: AppDb): UnitItem[] {
  return db
    .select({ id: unit.id, name: unit.name, isActive: unit.isActive, decimalsAllowed: unit.decimalsAllowed })
    .from(unit)
    .orderBy(asc(unit.id))
    .all()
}

function cleanName(name: string): string {
  const n = name.trim().replace(/\s+/g, ' ')
  if (!n) throw new ProductError('Enter a name')
  if (n.length > 60) throw new ProductError('Name is too long')
  return n
}

export function createCategory(db: AppDb, name: string): NamedItem {
  const n = cleanName(name)
  const dup = db.select().from(category).where(sql`lower(${category.name}) = lower(${n})`).get()
  if (dup) throw new ProductError(`Category "${dup.name}" already exists`)
  return db
    .insert(category)
    .values({ name: n })
    .returning({ id: category.id, name: category.name, isActive: category.isActive })
    .get()
}

export function createBrand(db: AppDb, name: string): NamedItem {
  const n = cleanName(name)
  const dup = db.select().from(brand).where(sql`lower(${brand.name}) = lower(${n})`).get()
  if (dup) throw new ProductError(`Brand "${dup.name}" already exists`)
  return db.insert(brand).values({ name: n }).returning({ id: brand.id, name: brand.name, isActive: brand.isActive }).get()
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

function productQuery(db: AppDb) {
  return db
    .select({
      id: product.id,
      name: product.name,
      partNo: product.partNo,
      modelNo: product.modelNo,
      categoryId: product.categoryId,
      categoryName: category.name,
      brandId: product.brandId,
      brandName: brand.name,
      unitId: product.unitId,
      unitName: unit.name,
      hsn: product.hsn,
      purchasePricePaise: product.purchasePricePaise,
      sellingPricePaise: product.sellingPricePaise,
      avgCostPaise: product.avgCostPaise,
      stockMilli: product.stockMilli,
      lowStockMilli: product.lowStockMilli,
      trackSerial: product.trackSerial,
      warrantyMonths: product.warrantyMonths,
      specs: product.specs,
      isActive: product.isActive
    })
    .from(product)
    .leftJoin(category, eq(product.categoryId, category.id))
    .leftJoin(brand, eq(product.brandId, brand.id))
    .innerJoin(unit, eq(product.unitId, unit.id))
}

export function getProduct(db: AppDb, id: number): ProductDto {
  const row = productQuery(db).where(eq(product.id, id)).get()
  if (!row) throw new ProductError('Product not found')
  return row
}

export function listProducts(db: AppDb, query: ProductListQuery = {}): ProductDto[] {
  const conditions: (SQL | undefined)[] = []
  if (!query.includeInactive) conditions.push(eq(product.isActive, true))
  const s = query.search?.trim()
  if (s) {
    const pattern = `%${s.replace(/[%_]/g, (c) => '\\' + c)}%`
    conditions.push(
      or(
        sql`${product.name} LIKE ${pattern} ESCAPE '\\'`,
        sql`${product.partNo} LIKE ${pattern} ESCAPE '\\'`,
        sql`${product.modelNo} LIKE ${pattern} ESCAPE '\\'`,
        sql`${brand.name} LIKE ${pattern} ESCAPE '\\'`
      )
    )
  }
  return productQuery(db)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(product.name))
    .all()
}

function assertUnitAllowsQty(db: AppDb, unitId: number, qtyMilli: number, what: string): void {
  const u = db.select().from(unit).where(eq(unit.id, unitId)).get()
  if (!u) throw new ProductError('Unit not found')
  if (!u.decimalsAllowed && qtyMilli % 1000 !== 0) {
    throw new ProductError(`${what} must be a whole number for unit ${u.name}`)
  }
}

function assertNoDuplicate(db: AppDb, input: ProductInput, exceptId?: number): void {
  if (!input.partNo) return
  const dup = db
    .select({ id: product.id, name: product.name })
    .from(product)
    .where(
      and(
        sql`lower(${product.partNo}) = lower(${input.partNo})`,
        input.brandId === null ? sql`${product.brandId} IS NULL` : eq(product.brandId, input.brandId)
      )
    )
    .all()
    .find((p) => p.id !== exceptId)
  if (dup) throw new ProductError(`Part number ${input.partNo} already exists for "${dup.name}"`)
}

export function createProduct(db: AppDb, raw: ProductCreateInput): ProductDto {
  const input = productCreateSchema.parse(raw)
  assertUnitAllowsQty(db, input.unitId, input.lowStockMilli, 'Low-stock level')
  assertUnitAllowsQty(db, input.unitId, input.openingStockMilli, 'Opening stock')
  if (input.trackSerial && input.openingStockMilli > 0) {
    throw new ProductError('For serial-number products, add opening stock through a purchase entry so each serial is recorded')
  }
  assertNoDuplicate(db, input)

  const { openingStockMilli, openingUnitCostPaise, ...fields } = input
  const id = db.transaction((tx) => {
    const created = tx
      .insert(product)
      .values({
        ...fields,
        stockMilli: openingStockMilli,
        avgCostPaise: openingStockMilli > 0 ? openingUnitCostPaise : fields.purchasePricePaise
      })
      .returning({ id: product.id })
      .get()
    if (openingStockMilli > 0) {
      tx.insert(stockMovement)
        .values({
          productId: created.id,
          movementDate: todayLocal(),
          qtyChangeMilli: openingStockMilli,
          docType: 'opening',
          unitCostPaise: openingUnitCostPaise,
          balanceAfterMilli: openingStockMilli,
          note: 'Opening stock'
        })
        .run()
    }
    tx.insert(auditLog).values({ action: 'product_create', docType: 'product', docId: created.id }).run()
    return created.id
  })
  return getProduct(db, id)
}

/** Edits details only. Stock and average cost change only through documents (rule 18). */
export function updateProduct(db: AppDb, id: number, raw: ProductInput): ProductDto {
  const input = productSchema.parse(raw)
  const existing = getProduct(db, id)
  if (existing.unitId !== input.unitId && existing.stockMilli !== 0) {
    throw new ProductError('Unit can be changed only when stock is zero')
  }
  if (existing.trackSerial !== input.trackSerial && existing.stockMilli !== 0) {
    throw new ProductError('Serial tracking can be switched only when stock is zero')
  }
  assertUnitAllowsQty(db, input.unitId, input.lowStockMilli, 'Low-stock level')
  assertNoDuplicate(db, input, id)
  db.transaction((tx) => {
    tx.update(product)
      .set({ ...input, updatedAt: new Date().toISOString() })
      .where(eq(product.id, id))
      .run()
    tx.insert(auditLog)
      .values({ action: 'product_update', docType: 'product', docId: id, details: { before: existing, after: input } })
      .run()
  })
  return getProduct(db, id)
}

/** Products are never deleted (rule 20); they are made inactive. */
export function setProductActive(db: AppDb, id: number, active: boolean): ProductDto {
  getProduct(db, id)
  db.transaction((tx) => {
    tx.update(product).set({ isActive: active, updatedAt: new Date().toISOString() }).where(eq(product.id, id)).run()
    tx.insert(auditLog)
      .values({ action: active ? 'product_activate' : 'product_deactivate', docType: 'product', docId: id })
      .run()
  })
  return getProduct(db, id)
}
