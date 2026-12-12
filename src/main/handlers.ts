/**
 * Every call the screens can make, mapped to the core services.
 * Has no Electron imports, so the same handlers can run in tests.
 */
import { z } from 'zod'
import { join } from 'path'
import { PUBLIC_CHANNELS, type Channel, type Result } from '@shared/api'
import type { AppDb } from './db/client'
import { financialYearOf } from './core/financial-year'
import * as auth from './services/auth'
import * as settings from './services/settings'
import * as products from './services/products'
import * as parties from './services/parties'
import * as purchases from './services/purchases'
import * as sales from './services/sales'
import * as payments from './services/payments'
import * as stock from './services/stock'
import * as backup from './services/backup'
import { getDashboard } from './services/dashboard'
import { billFileName, billHtml } from './print/billTemplate'

export interface HandlerContext {
  db: AppDb
  session: auth.Session
  version: string
  dbPath: string
  backupFolder: string
  /** Folder where bill PDFs are saved, e.g. Documents\AA Auto Spares Bills */
  billsFolder: string
  log: (msg: string, err?: unknown) => void
  chooseFolder: () => Promise<string | null>
  saveHtmlAsPdf: (html: string, filePath: string) => Promise<string>
  printHtml: (html: string) => Promise<true>
  showFile: (path: string) => Promise<true>
}

type Handler = (...args: any[]) => unknown // eslint-disable-line @typescript-eslint/no-explicit-any

export function friendlyError(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? 'Some details are not valid'
  if (e instanceof Error) {
    if (/UNIQUE constraint failed/.test(e.message)) return 'This record already exists'
    if (/FOREIGN KEY constraint failed/.test(e.message)) return 'A linked record is missing'
    return e.message
  }
  return 'Something went wrong'
}

export function createHandlers(ctx: HandlerContext): Record<Channel, Handler> {
  const { db, session } = ctx
  const backupFolders = (): string[] => {
    const ext = settings.getSettings(db).externalBackupFolder
    return ext ? [ctx.backupFolder, ext] : [ctx.backupFolder]
  }

  return {
    'app:info': () => ({ version: ctx.version, dbPath: ctx.dbPath, backupFolder: ctx.backupFolder }),
    'app:dashboard': () => getDashboard(db),

    'auth:status': () => auth.authStatus(db, session),
    'auth:setup': (input) => auth.setupOwner(db, session, input),
    'auth:login': (username: string, password: string) => auth.login(db, session, username, password),
    'auth:logout': () => auth.logout(db, session),
    'auth:resetPassword': (input) => auth.resetPassword(db, input),

    'settings:get': () => settings.getSettings(db),
    'settings:update': (input) => settings.updateSettings(db, input),

    'masters:categories': () => products.listCategories(db),
    'masters:brands': () => products.listBrands(db),
    'masters:units': () => products.listUnits(db),
    'masters:createCategory': (name: string) => products.createCategory(db, name),
    'masters:createBrand': (name: string) => products.createBrand(db, name),

    'products:list': (q) => products.listProducts(db, q ?? {}),
    'products:create': (input) => products.createProduct(db, input),
    'products:update': (id: number, input) => products.updateProduct(db, id, input),
    'products:setActive': (id: number, active: boolean) => products.setProductActive(db, id, active),

    'customers:list': (search: string, inactive: boolean) => parties.listParties(db, 'customer', search, inactive),
    'customers:create': (input) => parties.createParty(db, 'customer', input),
    'customers:update': (id: number, input) => parties.updateParty(db, 'customer', id, input),
    'customers:setActive': (id: number, active: boolean) => parties.setPartyActive(db, 'customer', id, active),
    'customers:ledger': (id: number) => parties.partyLedger(db, 'customer', id),

    'vendors:list': (search: string, inactive: boolean) => parties.listParties(db, 'vendor', search, inactive),
    'vendors:create': (input) => parties.createParty(db, 'vendor', input),
    'vendors:update': (id: number, input) => parties.updateParty(db, 'vendor', id, input),
    'vendors:setActive': (id: number, active: boolean) => parties.setPartyActive(db, 'vendor', id, active),
    'vendors:ledger': (id: number) => parties.partyLedger(db, 'vendor', id),

    'purchases:create': (input) => purchases.createPurchase(db, input),
    'purchases:list': (q) => purchases.listPurchases(db, q ?? {}),
    'purchases:get': (id: number) => purchases.getPurchase(db, id),
    'purchases:cancel': (id: number, reason: string) => purchases.cancelPurchase(db, id, reason),

    'sales:save': (input) => sales.saveSale(db, input),
    'sales:list': (q) => sales.listSales(db, q ?? {}),
    'sales:get': (id: number) => sales.getSale(db, id),
    'sales:cancel': (id: number, reason: string) => sales.cancelSale(db, id, reason),
    'sales:deleteDraft': (id: number) => sales.deleteDraft(db, id),

    'payments:record': (input) => payments.recordPayment(db, input),
    'payments:list': (q) => payments.listPayments(db, q ?? {}),

    'stock:movements': (productId: number) => stock.listMovements(db, productId),
    'stock:adjust': (input) => stock.adjustStock(db, input),
    'stock:serials': (productId: number, status) => stock.listSerials(db, productId, status ?? null),

    'print:salePdf': async (id: number) => {
      const s = sales.getSale(db, id)
      const fy = financialYearOf(s.billDate).label
      return ctx.saveHtmlAsPdf(billHtml(s), join(ctx.billsFolder, fy, billFileName(s)))
    },
    'print:salePrint': (id: number) => ctx.printHtml(billHtml(sales.getSale(db, id))),
    'print:showFile': (path: string) => {
      if (!path.startsWith(ctx.billsFolder)) throw new Error('Only bill files can be opened from here')
      return ctx.showFile(path)
    },

    'backup:now': () => backup.backupNow(db, backupFolders(), 'manual'),
    'backup:list': () => backup.listBackups(db),
    'backup:chooseExternalFolder': async () => {
      const folder = await ctx.chooseFolder()
      if (!folder) return null
      settings.updateSettings(db, { ...settings.getSettings(db), externalBackupFolder: folder })
      return folder
    }
  }
}

/** Run one call with the login check and friendly errors. */
export async function invoke(
  ctx: HandlerContext,
  handlers: Record<Channel, Handler>,
  channel: Channel,
  args: unknown[]
): Promise<Result<unknown>> {
  try {
    if (!handlers[channel]) return { ok: false, error: `Unknown call ${channel}` }
    if (!PUBLIC_CHANNELS.includes(channel) && !auth.authStatus(ctx.db, ctx.session).loggedIn) {
      return { ok: false, error: 'Please log in again' }
    }
    return { ok: true, data: await handlers[channel](...args) }
  } catch (e) {
    ctx.log(`Call ${channel} failed`, e)
    return { ok: false, error: friendlyError(e) }
  }
}
