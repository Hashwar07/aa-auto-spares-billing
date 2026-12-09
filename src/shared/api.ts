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

export interface ShopApi {
  app: {
    info(): Promise<Result<AppInfo>>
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
  backup: {
    now(): Promise<Result<BackupInfo[]>>
    list(): Promise<Result<BackupInfo[]>>
    chooseExternalFolder(): Promise<Result<string | null>>
  }
}

/** IPC channel names. Main and preload both import this list. */
export const CHANNELS = [
  'app:info',
  'auth:status',
  'auth:setup',
  'auth:login',
  'auth:logout',
  'auth:resetPassword',
  'settings:get',
  'settings:update',
  'masters:categories',
  'masters:brands',
  'masters:units',
  'masters:createCategory',
  'masters:createBrand',
  'products:list',
  'products:create',
  'products:update',
  'products:setActive',
  'backup:now',
  'backup:list',
  'backup:chooseExternalFolder'
] as const

export type Channel = (typeof CHANNELS)[number]

/** Calls allowed before login. */
export const PUBLIC_CHANNELS: readonly Channel[] = [
  'app:info',
  'auth:status',
  'auth:setup',
  'auth:login',
  'auth:resetPassword'
]
