import { BrowserWindow, dialog, ipcMain } from 'electron'
import { z } from 'zod'
import {
  PUBLIC_CHANNELS,
  type Channel,
  type ProductCreateInput,
  type ProductInput,
  type ProductListQuery,
  type ResetPasswordInput,
  type Result,
  type SettingsDto,
  type SetupInput
} from '@shared/api'
import type { AppDb } from './db/client'
import * as auth from './services/auth'
import * as settings from './services/settings'
import * as products from './services/products'
import * as backup from './services/backup'

export interface IpcContext {
  db: AppDb
  session: auth.Session
  version: string
  dbPath: string
  backupFolder: string
  log: (msg: string, err?: unknown) => void
}

function friendlyError(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? 'Some details are not valid'
  if (e instanceof Error) {
    if (/UNIQUE constraint failed/.test(e.message)) return 'This record already exists'
    if (/FOREIGN KEY constraint failed/.test(e.message)) return 'A linked record is missing'
    return e.message
  }
  return 'Something went wrong'
}

export function registerIpc(ctx: IpcContext): void {
  const { db, session } = ctx

  function handle<A extends unknown[], T>(channel: Channel, fn: (...args: A) => T | Promise<T>): void {
    ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<Result<T>> => {
      try {
        if (!PUBLIC_CHANNELS.includes(channel) && !auth.authStatus(db, session).loggedIn) {
          return { ok: false, error: 'Please log in again' }
        }
        return { ok: true, data: await fn(...(args as A)) }
      } catch (e) {
        ctx.log(`IPC ${channel} failed`, e)
        return { ok: false, error: friendlyError(e) }
      }
    })
  }

  const backupFolders = (): string[] => {
    const ext = settings.getSettings(db).externalBackupFolder
    return ext ? [ctx.backupFolder, ext] : [ctx.backupFolder]
  }

  handle('app:info', () => ({ version: ctx.version, dbPath: ctx.dbPath, backupFolder: ctx.backupFolder }))

  handle('auth:status', () => auth.authStatus(db, session))
  handle('auth:setup', (input: SetupInput) => auth.setupOwner(db, session, input))
  handle('auth:login', (username: string, password: string) => auth.login(db, session, username, password))
  handle('auth:logout', () => auth.logout(db, session))
  handle('auth:resetPassword', (input: ResetPasswordInput) => auth.resetPassword(db, input))

  handle('settings:get', () => settings.getSettings(db))
  handle('settings:update', (input: SettingsDto) => settings.updateSettings(db, input))

  handle('masters:categories', () => products.listCategories(db))
  handle('masters:brands', () => products.listBrands(db))
  handle('masters:units', () => products.listUnits(db))
  handle('masters:createCategory', (name: string) => products.createCategory(db, name))
  handle('masters:createBrand', (name: string) => products.createBrand(db, name))

  handle('products:list', (query: ProductListQuery) => products.listProducts(db, query ?? {}))
  handle('products:create', (input: ProductCreateInput) => products.createProduct(db, input))
  handle('products:update', (id: number, input: ProductInput) => products.updateProduct(db, id, input))
  handle('products:setActive', (id: number, active: boolean) => products.setProductActive(db, id, active))

  handle('backup:now', () => backup.backupNow(db, backupFolders(), 'manual'))
  handle('backup:list', () => backup.listBackups(db))
  handle('backup:chooseExternalFolder', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const opts = {
      title: 'Choose a second backup folder (pen drive or Google Drive folder)',
      properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || res.filePaths.length === 0) return null
    const folder = res.filePaths[0]
    settings.updateSettings(db, { ...settings.getSettings(db), externalBackupFolder: folder })
    return folder
  })
}
