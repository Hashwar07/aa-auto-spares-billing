/**
 * The fixed list of calls the screens may make to the core (SRS section 7).
 * The preload script exposes exactly these as `window.api`; nothing else is reachable.
 */
import type { BasisPoints, Milli, Paise } from './money'

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export interface AuthStatus {
  hasOwner: boolean
  loggedIn: boolean
  username: string | null
}

export interface SetupInput {
  username: string
  password: string
  shopName: string
}

export interface SetupResult {
  recoveryKey: string
}

export interface ResetPasswordInput {
  recoveryKey: string
  newPassword: string
}

export interface SettingsDto {
  shopName: string
  addressLine1: string
  addressLine2: string
  city: string
  pincode: string
  phone: string
  email: string
  gstin: string
  stateName: string
  stateCode: string
  gstScheme: 'composition' | 'regular'
  compositionRateBp: BasisPoints
  roundOffToRupee: boolean
  billFooter: string
  billTerms: string
  externalBackupFolder: string | null
  idleLockMinutes: number
}

export interface NamedItem {
  id: number
  name: string
  isActive: boolean
}

export interface UnitItem extends NamedItem {
  decimalsAllowed: boolean
}

export interface ProductDto {
  id: number
  name: string
  partNo: string
  modelNo: string
  categoryId: number | null
  categoryName: string | null
  brandId: number | null
  brandName: string | null
  unitId: number
  unitName: string
  hsn: string
  purchasePricePaise: Paise
  sellingPricePaise: Paise
  avgCostPaise: Paise
  stockMilli: Milli
  lowStockMilli: Milli
  trackSerial: boolean
  warrantyMonths: number
  specs: string
  isActive: boolean
}

export interface ProductInput {
  name: string
  partNo: string
  modelNo: string
  categoryId: number | null
  brandId: number | null
  unitId: number
  hsn: string
  purchasePricePaise: Paise
  sellingPricePaise: Paise
  lowStockMilli: Milli
  trackSerial: boolean
  warrantyMonths: number
  specs: string
}

export interface ProductCreateInput extends ProductInput {
  /** Stock already in the shop on the day the product is added. */
  openingStockMilli: Milli
  /** Cost per unit of that opening stock. */
  openingUnitCostPaise: Paise
}

export interface ProductListQuery {
  search?: string
  includeInactive?: boolean
}

export interface BackupInfo {
  filePath: string
  sizeBytes: number
  kind: 'auto' | 'manual' | 'pre_update' | 'pre_restore'
  at: string
}

export interface AppInfo {
  version: string
  dbPath: string
  backupFolder: string
}

export type PaymentMode = 'cash' | 'upi' | 'bank'
export type DocStatus = 'draft' | 'final' | 'cancelled'

// ---------------------------------------------------------------------------
// Parties (customers and vendors)
// ---------------------------------------------------------------------------

export interface PartyDto {
  id: number
  name: string
  phone: string
  address: string
  gstin: string
  openingBalancePaise: Paise
  isWalkIn: boolean
  isActive: boolean
  /** Customers: what they owe the shop. Vendors: what the shop owes them. Negative = advance. */
  balancePaise: Paise
}

export interface PartyInput {
  name: string
  phone: string
  address: string
  gstin: string
  openingBalancePaise: Paise
}

export interface LedgerEntry {
  date: string
  kind: 'opening' | 'sale' | 'purchase' | 'payment'
  docId: number | null
  number: string | null
  description: string
  status: 'final' | 'cancelled'
  /** Increases the balance (a bill). */
  chargePaise: Paise
  /** Decreases the balance (a payment). */
  paidPaise: Paise
  balancePaise: Paise
}

export interface PartyLedger {
  party: PartyDto
  entries: LedgerEntry[]
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export interface PaymentInput {
  amountPaise: Paise
  mode: PaymentMode
  reference: string
}

export interface PaymentRecordInput extends PaymentInput {
  partyType: 'customer' | 'vendor'
  partyId: number
  paymentDate: string
  notes: string
}

export interface PaymentDto {
  id: number
  number: string | null
  direction: 'in' | 'out'
  partyType: 'customer' | 'vendor'
  partyId: number
  partyName: string
  mode: PaymentMode
  amountPaise: Paise
  reference: string
  paymentDate: string
  notes: string
  status: 'final' | 'cancelled'
}

export interface PaymentListQuery {
  from?: string
  to?: string
  partyType?: 'customer' | 'vendor'
}

// ---------------------------------------------------------------------------
// Purchases
// ---------------------------------------------------------------------------

export interface PurchaseLineInput {
  productId: number
  qtyMilli: Milli
  ratePaise: Paise
  gstRateBp: BasisPoints
  serials: string[]
}

export interface PurchaseInput {
  idempotencyKey: string
  vendorId: number
  vendorBillNo: string
  vendorBillDate: string
  hasGst: boolean
  lines: PurchaseLineInput[]
  otherChargesPaise: Paise
  roundOff: boolean
  notes: string
  payment: PaymentInput | null
}

export interface PurchaseSummary {
  id: number
  number: string | null
  vendorId: number
  vendorName: string
  vendorBillNo: string
  vendorBillDate: string
  totalPaise: Paise
  paidPaise: Paise
  status: DocStatus
}

export interface PurchaseLineDto {
  id: number
  productId: number
  productName: string
  partNo: string
  unitName: string
  qtyMilli: Milli
  ratePaise: Paise
  taxablePaise: Paise
  gstRateBp: BasisPoints
  gstPaise: Paise
  lineCostPaise: Paise
  serials: string[]
}

export interface PurchaseDetail extends PurchaseSummary {
  hasGst: boolean
  subtotalPaise: Paise
  gstPaise: Paise
  otherChargesPaise: Paise
  roundOffPaise: Paise
  notes: string
  cancelReason: string | null
  lines: PurchaseLineDto[]
}

export interface DocListQuery {
  search?: string
  from?: string
  to?: string
  status?: DocStatus
}

// ---------------------------------------------------------------------------
// Sales (Bill of Supply)
// ---------------------------------------------------------------------------

export type DiscountInput = { kind: 'amount'; paise: Paise } | { kind: 'percent'; bp: BasisPoints }

export interface SaleLineInput {
  productId: number
  qtyMilli: Milli
  ratePaise: Paise
  discount: DiscountInput | null
  serialIds: number[]
}

export interface SaleInput {
  idempotencyKey: string
  /** Set when saving changes to an existing draft. */
  draftId: number | null
  customerId: number
  billDate: string
  lines: SaleLineInput[]
  billDiscount: DiscountInput | null
  notes: string
  /** Money received with the bill. Ignored for drafts. */
  payment: PaymentInput | null
  finalize: boolean
}

export interface SaleSummary {
  id: number
  number: string | null
  customerId: number
  customerName: string
  billDate: string
  totalPaise: Paise
  paidPaise: Paise
  status: DocStatus
}

export interface SaleLineDto {
  id: number
  productId: number
  name: string
  partNo: string
  unit: string
  hsn: string
  qtyMilli: Milli
  ratePaise: Paise
  grossPaise: Paise
  lineDiscountPaise: Paise
  billDiscountSharePaise: Paise
  netPaise: Paise
  costPaise: Paise
  serials: { id: number; serialNo: string }[]
}

export interface CustomerSnapshot {
  name: string
  phone: string
  address: string
  gstin: string
}

export interface SaleDetail extends SaleSummary {
  subtotalPaise: Paise
  lineDiscountPaise: Paise
  billDiscountPaise: Paise
  roundOffPaise: Paise
  notes: string
  cancelReason: string | null
  customer: CustomerSnapshot
  shop: SettingsDto
  lines: SaleLineDto[]
}

// ---------------------------------------------------------------------------
// Stock
// ---------------------------------------------------------------------------

export interface StockMovementDto {
  id: number
  date: string
  qtyChangeMilli: Milli
  docType: string
  docId: number | null
  docNumber: string | null
  unitCostPaise: Paise
  balanceAfterMilli: Milli
  note: string
}

export interface StockAdjustInput {
  productId: number
  qtyChangeMilli: Milli
  /** Cost per unit for stock coming in; null = current average cost. */
  unitCostPaise: Paise | null
  reason: string
}

export interface SerialDto {
  id: number
  serialNo: string
  status: 'in_stock' | 'sold' | 'returned_to_vendor'
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

export interface DashboardDto {
  todaySalesPaise: Paise
  todayBills: number
  todayCashInPaise: Paise
  monthSalesPaise: Paise
  monthProfitPaise: Paise
  receivablePaise: Paise
  payablePaise: Paise
  stockValuePaise: Paise
  lowStockCount: number
}

export interface ShopApi {
  app: {
    info(): Promise<Result<AppInfo>>
    dashboard(): Promise<Result<DashboardDto>>
  }
  auth: {
    status(): Promise<Result<AuthStatus>>
    setup(input: SetupInput): Promise<Result<SetupResult>>
    login(username: string, password: string): Promise<Result<AuthStatus>>
    logout(): Promise<Result<AuthStatus>>
    resetPassword(input: ResetPasswordInput): Promise<Result<true>>
  }
  settings: {
    get(): Promise<Result<SettingsDto>>
    update(input: SettingsDto): Promise<Result<SettingsDto>>
  }
  masters: {
    categories(): Promise<Result<NamedItem[]>>
    brands(): Promise<Result<NamedItem[]>>
    units(): Promise<Result<UnitItem[]>>
    createCategory(name: string): Promise<Result<NamedItem>>
    createBrand(name: string): Promise<Result<NamedItem>>
  }
  products: {
    list(query: ProductListQuery): Promise<Result<ProductDto[]>>
    create(input: ProductCreateInput): Promise<Result<ProductDto>>
    update(id: number, input: ProductInput): Promise<Result<ProductDto>>
    setActive(id: number, active: boolean): Promise<Result<ProductDto>>
  }
  customers: {
    list(search: string, includeInactive: boolean): Promise<Result<PartyDto[]>>
    create(input: PartyInput): Promise<Result<PartyDto>>
    update(id: number, input: PartyInput): Promise<Result<PartyDto>>
    setActive(id: number, active: boolean): Promise<Result<PartyDto>>
    ledger(id: number): Promise<Result<PartyLedger>>
  }
  vendors: {
    list(search: string, includeInactive: boolean): Promise<Result<PartyDto[]>>
    create(input: PartyInput): Promise<Result<PartyDto>>
    update(id: number, input: PartyInput): Promise<Result<PartyDto>>
    setActive(id: number, active: boolean): Promise<Result<PartyDto>>
    ledger(id: number): Promise<Result<PartyLedger>>
  }
  purchases: {
    create(input: PurchaseInput): Promise<Result<PurchaseDetail>>
    list(query: DocListQuery): Promise<Result<PurchaseSummary[]>>
    get(id: number): Promise<Result<PurchaseDetail>>
    cancel(id: number, reason: string): Promise<Result<PurchaseDetail>>
  }
  sales: {
    save(input: SaleInput): Promise<Result<SaleDetail>>
    list(query: DocListQuery): Promise<Result<SaleSummary[]>>
    get(id: number): Promise<Result<SaleDetail>>
    cancel(id: number, reason: string): Promise<Result<SaleDetail>>
    deleteDraft(id: number): Promise<Result<true>>
  }
  payments: {
    record(input: PaymentRecordInput): Promise<Result<PaymentDto>>
    list(query: PaymentListQuery): Promise<Result<PaymentDto[]>>
  }
  stock: {
    movements(productId: number): Promise<Result<StockMovementDto[]>>
    adjust(input: StockAdjustInput): Promise<Result<ProductDto>>
    serials(productId: number, status: SerialDto['status'] | null): Promise<Result<SerialDto[]>>
  }
  print: {
    salePdf(id: number): Promise<Result<string>>
    salePrint(id: number): Promise<Result<true>>
    showFile(path: string): Promise<Result<true>>
  }
  backup: {
    now(): Promise<Result<BackupInfo[]>>
    list(): Promise<Result<BackupInfo[]>>
    chooseExternalFolder(): Promise<Result<string | null>>
  }
}

/** Every namespace and method of ShopApi. The preload builds window.api from this list. */
export const API_METHODS = {
  app: ['info', 'dashboard'],
  auth: ['status', 'setup', 'login', 'logout', 'resetPassword'],
  settings: ['get', 'update'],
  masters: ['categories', 'brands', 'units', 'createCategory', 'createBrand'],
  products: ['list', 'create', 'update', 'setActive'],
  customers: ['list', 'create', 'update', 'setActive', 'ledger'],
  vendors: ['list', 'create', 'update', 'setActive', 'ledger'],
  purchases: ['create', 'list', 'get', 'cancel'],
  sales: ['save', 'list', 'get', 'cancel', 'deleteDraft'],
  payments: ['record', 'list'],
  stock: ['movements', 'adjust', 'serials'],
  print: ['salePdf', 'salePrint', 'showFile'],
  backup: ['now', 'list', 'chooseExternalFolder']
} as const satisfies { [K in keyof ShopApi]: readonly (keyof ShopApi[K])[] }

type ChannelOf<N extends keyof ShopApi> = `${N & string}:${(typeof API_METHODS)[N][number] & string}`

/** IPC channel names, e.g. "sales:save". */
export type Channel = { [N in keyof ShopApi]: ChannelOf<N> }[keyof ShopApi]

export const CHANNELS: readonly Channel[] = (Object.keys(API_METHODS) as (keyof ShopApi)[]).flatMap((ns) =>
  API_METHODS[ns].map((m) => `${ns}:${m}` as Channel)
)

/** Calls allowed before login. */
export const PUBLIC_CHANNELS: readonly Channel[] = [
  'app:info',
  'auth:status',
  'auth:setup',
  'auth:login',
  'auth:resetPassword'
]
