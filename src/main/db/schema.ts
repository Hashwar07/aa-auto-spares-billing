/**
 * Database schema for AA Auto Spares Billing.
 *
 * Conventions (see docs/SRS.md, section 6):
 * - Money columns end in `_paise` and hold whole paise as integers (₹450.75 = 45075).
 * - Quantity columns end in `_milli` and hold thousandths of a unit as integers (2.5 kg = 2500).
 * - Percentages end in `_bp` and hold basis points (18% = 1800).
 * - Dates are 'YYYY-MM-DD' text; timestamps are ISO text in local time.
 * - Final documents are never deleted or edited; they are cancelled or reversed.
 */
import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const now = sql`(strftime('%Y-%m-%dT%H:%M:%S', 'now', 'localtime'))`

const timestamps = {
  createdAt: text('created_at').notNull().default(now),
  updatedAt: text('updated_at').notNull().default(now)
}

const id = () => integer('id').primaryKey({ autoIncrement: true })

export type DocStatus = 'draft' | 'final' | 'cancelled'

// ---------------------------------------------------------------------------
// Setup and masters
// ---------------------------------------------------------------------------

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(), // always 1
  shopName: text('shop_name').notNull(),
  addressLine1: text('address_line1').notNull().default(''),
  addressLine2: text('address_line2').notNull().default(''),
  city: text('city').notNull().default(''),
  pincode: text('pincode').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  gstin: text('gstin').notNull().default(''),
  stateName: text('state_name').notNull().default('Tamil Nadu'),
  stateCode: text('state_code').notNull().default('33'),
  logoPath: text('logo_path'),
  gstScheme: text('gst_scheme', { enum: ['composition', 'regular'] }).notNull().default('composition'),
  compositionRateBp: integer('composition_rate_bp').notNull().default(0),
  roundOffToRupee: integer('round_off_to_rupee', { mode: 'boolean' }).notNull().default(true),
  billFooter: text('bill_footer').notNull().default('Thank you for your business!'),
  billTerms: text('bill_terms').notNull().default('Goods once sold will be taken back only as per shop policy.'),
  externalBackupFolder: text('external_backup_folder'),
  idleLockMinutes: integer('idle_lock_minutes').notNull().default(15),
  ...timestamps
})

export const appUser = sqliteTable('app_user', {
  id: id(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  recoveryKeyHash: text('recovery_key_hash').notNull(),
  lastLoginAt: text('last_login_at'),
  ...timestamps
})

export const financialYear = sqliteTable('financial_year', {
  id: id(),
  label: text('label').notNull().unique(), // e.g. 2026-27
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: integer('is_current', { mode: 'boolean' }).notNull().default(false),
  ...timestamps
})

export const DOC_TYPES = ['BOS', 'TAX', 'QT', 'SR', 'PUR', 'PR', 'RCT', 'PAY'] as const
export type DocType = (typeof DOC_TYPES)[number]

export const numberSeries = sqliteTable(
  'number_series',
  {
    id: id(),
    docType: text('doc_type', { enum: DOC_TYPES }).notNull(),
    financialYearId: integer('financial_year_id')
      .notNull()
      .references(() => financialYear.id),
    prefix: text('prefix').notNull(),
    nextNumber: integer('next_number').notNull().default(1),
    ...timestamps
  },
  (t) => [uniqueIndex('number_series_doc_fy').on(t.docType, t.financialYearId)]
)

export const category = sqliteTable('category', {
  id: id(),
  name: text('name').notNull().unique(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  ...timestamps
})

export const brand = sqliteTable('brand', {
  id: id(),
  name: text('name').notNull().unique(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  ...timestamps
})

export const unit = sqliteTable('unit', {
  id: id(),
  name: text('name').notNull().unique(), // Nos, Set, Kg ...
  decimalsAllowed: integer('decimals_allowed', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  ...timestamps
})

export const product = sqliteTable(
  'product',
  {
    id: id(),
    name: text('name').notNull(),
    partNo: text('part_no').notNull().default(''),
    modelNo: text('model_no').notNull().default(''),
    categoryId: integer('category_id').references(() => category.id),
    brandId: integer('brand_id').references(() => brand.id),
    unitId: integer('unit_id')
      .notNull()
      .references(() => unit.id),
    hsn: text('hsn').notNull().default(''),
    gstRateBp: integer('gst_rate_bp').notNull().default(0), // used only in regular scheme
    purchasePricePaise: integer('purchase_price_paise').notNull().default(0), // last purchase rate
    sellingPricePaise: integer('selling_price_paise').notNull().default(0),
    avgCostPaise: integer('avg_cost_paise').notNull().default(0), // weighted average cost per unit
    stockMilli: integer('stock_milli').notNull().default(0),
    lowStockMilli: integer('low_stock_milli').notNull().default(0),
    trackSerial: integer('track_serial', { mode: 'boolean' }).notNull().default(false),
    warrantyMonths: integer('warranty_months').notNull().default(0),
    specs: text('specs').notNull().default(''),
    imagePath: text('image_path'), // reserved for a later version
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps
  },
  (t) => [index('product_name_idx').on(t.name), index('product_part_idx').on(t.partNo)]
)

export const vendor = sqliteTable('vendor', {
  id: id(),
  name: text('name').notNull(),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  gstin: text('gstin').notNull().default(''),
  openingBalancePaise: integer('opening_balance_paise').notNull().default(0), // + = shop owes vendor
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  ...timestamps
})

export const customer = sqliteTable(
  'customer',
  {
    id: id(),
    name: text('name').notNull(),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    gstin: text('gstin').notNull().default(''),
    openingBalancePaise: integer('opening_balance_paise').notNull().default(0), // + = customer owes shop
    isWalkIn: integer('is_walk_in', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps
  },
  (t) => [index('customer_phone_idx').on(t.phone)]
)

export const expenseType = sqliteTable('expense_type', {
  id: id(),
  name: text('name').notNull().unique(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  ...timestamps
})

// ---------------------------------------------------------------------------
// Purchases
// ---------------------------------------------------------------------------

export const purchase = sqliteTable(
  'purchase',
  {
    id: id(),
    number: text('number').unique(), // PUR/2026-27/0001, set on finalize
    idempotencyKey: text('idempotency_key').notNull().unique(),
    vendorId: integer('vendor_id')
      .notNull()
      .references(() => vendor.id),
    vendorBillNo: text('vendor_bill_no').notNull().default(''),
    vendorBillDate: text('vendor_bill_date').notNull(),
    hasGst: integer('has_gst', { mode: 'boolean' }).notNull().default(true),
    subtotalPaise: integer('subtotal_paise').notNull().default(0),
    gstPaise: integer('gst_paise').notNull().default(0),
    otherChargesPaise: integer('other_charges_paise').notNull().default(0),
    roundOffPaise: integer('round_off_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull().default(0),
    paidPaise: integer('paid_paise').notNull().default(0),
    status: text('status', { enum: ['draft', 'final', 'cancelled'] }).notNull().default('draft'),
    cancelReason: text('cancel_reason'),
    notes: text('notes').notNull().default(''),
    finalizedAt: text('finalized_at'),
    ...timestamps
  },
  (t) => [index('purchase_vendor_idx').on(t.vendorId), index('purchase_date_idx').on(t.vendorBillDate)]
)

export const purchaseLine = sqliteTable('purchase_line', {
  id: id(),
  purchaseId: integer('purchase_id')
    .notNull()
    .references(() => purchase.id),
  productId: integer('product_id')
    .notNull()
    .references(() => product.id),
  qtyMilli: integer('qty_milli').notNull(),
  ratePaise: integer('rate_paise').notNull(), // per unit, before GST
  taxablePaise: integer('taxable_paise').notNull(),
  gstRateBp: integer('gst_rate_bp').notNull().default(0),
  gstPaise: integer('gst_paise').notNull().default(0),
  lineCostPaise: integer('line_cost_paise').notNull() // taxable + GST (composition: GST is a cost)
})

// ---------------------------------------------------------------------------
// Sales
// ---------------------------------------------------------------------------

export const sale = sqliteTable(
  'sale',
  {
    id: id(),
    number: text('number').unique(), // BOS/2026-27/0001, set on finalize
    docKind: text('doc_kind', { enum: ['BOS', 'TAX'] }).notNull().default('BOS'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    customerId: integer('customer_id')
      .notNull()
      .references(() => customer.id),
    customerSnapshot: text('customer_snapshot', { mode: 'json' }),
    shopSnapshot: text('shop_snapshot', { mode: 'json' }),
    billDate: text('bill_date').notNull(),
    subtotalPaise: integer('subtotal_paise').notNull().default(0),
    lineDiscountPaise: integer('line_discount_paise').notNull().default(0),
    billDiscountPaise: integer('bill_discount_paise').notNull().default(0),
    taxPaise: integer('tax_paise').notNull().default(0), // 0 under composition
    roundOffPaise: integer('round_off_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull().default(0),
    paidPaise: integer('paid_paise').notNull().default(0),
    status: text('status', { enum: ['draft', 'final', 'cancelled'] }).notNull().default('draft'),
    cancelReason: text('cancel_reason'),
    quotationId: integer('quotation_id'),
    notes: text('notes').notNull().default(''),
    finalizedAt: text('finalized_at'),
    ...timestamps
  },
  (t) => [index('sale_customer_idx').on(t.customerId), index('sale_date_idx').on(t.billDate)]
)

export const saleLine = sqliteTable('sale_line', {
  id: id(),
  saleId: integer('sale_id')
    .notNull()
    .references(() => sale.id),
  productId: integer('product_id')
    .notNull()
    .references(() => product.id),
  nameSnapshot: text('name_snapshot').notNull(),
  partNoSnapshot: text('part_no_snapshot').notNull().default(''),
  unitSnapshot: text('unit_snapshot').notNull(),
  hsnSnapshot: text('hsn_snapshot').notNull().default(''),
  qtyMilli: integer('qty_milli').notNull(),
  ratePaise: integer('rate_paise').notNull(),
  grossPaise: integer('gross_paise').notNull(),
  lineDiscountPaise: integer('line_discount_paise').notNull().default(0),
  billDiscountSharePaise: integer('bill_discount_share_paise').notNull().default(0),
  netPaise: integer('net_paise').notNull(),
  gstRateBp: integer('gst_rate_bp').notNull().default(0),
  taxPaise: integer('tax_paise').notNull().default(0),
  unitCostPaise: integer('unit_cost_paise').notNull().default(0), // avg cost at time of sale
  costPaise: integer('cost_paise').notNull().default(0)
})

export const quotation = sqliteTable('quotation', {
  id: id(),
  number: text('number').unique(),
  customerId: integer('customer_id')
    .notNull()
    .references(() => customer.id),
  quoteDate: text('quote_date').notNull(),
  validUntil: text('valid_until'),
  subtotalPaise: integer('subtotal_paise').notNull().default(0),
  discountPaise: integer('discount_paise').notNull().default(0),
  roundOffPaise: integer('round_off_paise').notNull().default(0),
  totalPaise: integer('total_paise').notNull().default(0),
  status: text('status', { enum: ['draft', 'final', 'cancelled'] }).notNull().default('draft'),
  convertedSaleId: integer('converted_sale_id').references(() => sale.id),
  notes: text('notes').notNull().default(''),
  ...timestamps
})

export const quotationLine = sqliteTable('quotation_line', {
  id: id(),
  quotationId: integer('quotation_id')
    .notNull()
    .references(() => quotation.id),
  productId: integer('product_id')
    .notNull()
    .references(() => product.id),
  nameSnapshot: text('name_snapshot').notNull(),
  qtyMilli: integer('qty_milli').notNull(),
  ratePaise: integer('rate_paise').notNull(),
  discountPaise: integer('discount_paise').notNull().default(0),
  netPaise: integer('net_paise').notNull()
})

// ---------------------------------------------------------------------------
// Returns
// ---------------------------------------------------------------------------

export const salesReturn = sqliteTable('sales_return', {
  id: id(),
  number: text('number').unique(),
  saleId: integer('sale_id')
    .notNull()
    .references(() => sale.id),
  returnDate: text('return_date').notNull(),
  refundMode: text('refund_mode', { enum: ['cash', 'upi', 'bank', 'credit'] }).notNull(),
  totalPaise: integer('total_paise').notNull(),
  reason: text('reason').notNull().default(''),
  status: text('status', { enum: ['draft', 'final', 'cancelled'] }).notNull().default('draft'),
  ...timestamps
})

export const salesReturnLine = sqliteTable('sales_return_line', {
  id: id(),
  salesReturnId: integer('sales_return_id')
    .notNull()
    .references(() => salesReturn.id),
  saleLineId: integer('sale_line_id')
    .notNull()
    .references(() => saleLine.id),
  qtyMilli: integer('qty_milli').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  costPaise: integer('cost_paise').notNull()
})

export const purchaseReturn = sqliteTable('purchase_return', {
  id: id(),
  number: text('number').unique(),
  purchaseId: integer('purchase_id')
    .notNull()
    .references(() => purchase.id),
  returnDate: text('return_date').notNull(),
  totalPaise: integer('total_paise').notNull(),
  reason: text('reason').notNull().default(''),
  status: text('status', { enum: ['draft', 'final', 'cancelled'] }).notNull().default('draft'),
  ...timestamps
})

export const purchaseReturnLine = sqliteTable('purchase_return_line', {
  id: id(),
  purchaseReturnId: integer('purchase_return_id')
    .notNull()
    .references(() => purchaseReturn.id),
  purchaseLineId: integer('purchase_line_id')
    .notNull()
    .references(() => purchaseLine.id),
  qtyMilli: integer('qty_milli').notNull(),
  amountPaise: integer('amount_paise').notNull()
})

// ---------------------------------------------------------------------------
// Payments and expenses
// ---------------------------------------------------------------------------

export const payment = sqliteTable(
  'payment',
  {
    id: id(),
    number: text('number').unique(), // RCT/... for money in, PAY/... for money out
    direction: text('direction', { enum: ['in', 'out'] }).notNull(),
    partyType: text('party_type', { enum: ['customer', 'vendor'] }).notNull(),
    partyId: integer('party_id').notNull(),
    mode: text('mode', { enum: ['cash', 'upi', 'bank'] }).notNull(),
    amountPaise: integer('amount_paise').notNull(),
    reference: text('reference').notNull().default(''),
    paymentDate: text('payment_date').notNull(),
    notes: text('notes').notNull().default(''),
    status: text('status', { enum: ['final', 'cancelled'] }).notNull().default('final'),
    ...timestamps
  },
  (t) => [index('payment_party_idx').on(t.partyType, t.partyId)]
)

export const paymentAllocation = sqliteTable('payment_allocation', {
  id: id(),
  paymentId: integer('payment_id')
    .notNull()
    .references(() => payment.id),
  docType: text('doc_type', { enum: ['sale', 'purchase', 'opening'] }).notNull(),
  docId: integer('doc_id'),
  amountPaise: integer('amount_paise').notNull()
})

export const expense = sqliteTable('expense', {
  id: id(),
  expenseTypeId: integer('expense_type_id')
    .notNull()
    .references(() => expenseType.id),
  expenseDate: text('expense_date').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  mode: text('mode', { enum: ['cash', 'upi', 'bank'] }).notNull(),
  note: text('note').notNull().default(''),
  status: text('status', { enum: ['final', 'cancelled'] }).notNull().default('final'),
  ...timestamps
})

// ---------------------------------------------------------------------------
// Stock and serial numbers
// ---------------------------------------------------------------------------

export const STOCK_DOC_TYPES = [
  'opening',
  'purchase',
  'purchase_cancel',
  'sale',
  'sale_cancel',
  'sales_return',
  'purchase_return',
  'adjustment'
] as const

export const stockMovement = sqliteTable(
  'stock_movement',
  {
    id: id(),
    productId: integer('product_id')
      .notNull()
      .references(() => product.id),
    movementDate: text('movement_date').notNull(),
    qtyChangeMilli: integer('qty_change_milli').notNull(), // + in, - out
    docType: text('doc_type', { enum: STOCK_DOC_TYPES }).notNull(),
    docId: integer('doc_id'),
    unitCostPaise: integer('unit_cost_paise').notNull().default(0),
    balanceAfterMilli: integer('balance_after_milli').notNull(),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull().default(now)
  },
  (t) => [index('stock_movement_product_idx').on(t.productId, t.id)]
)

export const serialNumber = sqliteTable(
  'serial_number',
  {
    id: id(),
    productId: integer('product_id')
      .notNull()
      .references(() => product.id),
    serialNo: text('serial_no').notNull(),
    purchaseLineId: integer('purchase_line_id').references(() => purchaseLine.id),
    saleLineId: integer('sale_line_id').references(() => saleLine.id),
    status: text('status', { enum: ['in_stock', 'sold', 'returned_to_vendor'] }).notNull().default('in_stock'),
    warrantyUntil: text('warranty_until'),
    ...timestamps
  },
  (t) => [uniqueIndex('serial_product_no').on(t.productId, t.serialNo)]
)

export const serviceRecord = sqliteTable('service_record', {
  id: id(),
  serialNumberId: integer('serial_number_id')
    .notNull()
    .references(() => serialNumber.id),
  serviceDate: text('service_date').notNull(),
  problem: text('problem').notNull(),
  action: text('action').notNull().default(''),
  chargePaise: integer('charge_paise').notNull().default(0),
  ...timestamps
})

// ---------------------------------------------------------------------------
// Housekeeping
// ---------------------------------------------------------------------------

export const auditLog = sqliteTable('audit_log', {
  id: id(),
  action: text('action').notNull(),
  docType: text('doc_type'),
  docId: integer('doc_id'),
  details: text('details', { mode: 'json' }),
  at: text('at').notNull().default(now)
})

export const backupLog = sqliteTable('backup_log', {
  id: id(),
  filePath: text('file_path').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  kind: text('kind', { enum: ['auto', 'manual', 'pre_update', 'pre_restore'] }).notNull(),
  at: text('at').notNull().default(now)
})
