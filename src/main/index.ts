import { app, BrowserWindow, dialog, Menu, shell } from 'electron'
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { openDb, type AppDb } from './db/client'
import { backupLog } from './db/schema'
import { createSession } from './services/auth'
import { backupNow, listBackups } from './services/backup'
import { getSettings } from './services/settings'
import { todayLocal } from './core/financial-year'
import { registerIpc } from './ipc'

const isDev = !app.isPackaged

const paths = {
  dataDir: join(app.getPath('userData'), 'data'),
  dbFile: join(app.getPath('userData'), 'data', 'aa-auto-spares.db'),
  backupDir: join(app.getPath('userData'), 'Backups'),
  logFile: join(app.getPath('userData'), 'app.log'),
  versionFile: join(app.getPath('userData'), 'data', 'last-version.txt'),
  migrations: isDev ? join(app.getAppPath(), 'src', 'main', 'db', 'migrations') : join(process.resourcesPath, 'migrations')
}

function log(msg: string, err?: unknown): void {
  const line = `${new Date().toISOString()} ${msg}${err ? ' :: ' + (err instanceof Error ? err.stack : String(err)) : ''}\n`
  try {
    appendFileSync(paths.logFile, line)
  } catch {
    // logging must never crash the app
  }
  if (isDev) console.log(line.trim())
}

function stamp(): string {
  return new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
}

/** Rule: back up before a software update changes the database. */
function backupBeforeUpdate(): string | null {
  if (!existsSync(paths.dbFile)) return null
  const last = existsSync(paths.versionFile) ? readFileSync(paths.versionFile, 'utf8').trim() : ''
  if (last === app.getVersion()) return null
  mkdirSync(paths.backupDir, { recursive: true })
  const target = join(paths.backupDir, `aa-auto-spares_pre_update_${stamp()}.db`)
  copyFileSync(paths.dbFile, target)
  if (existsSync(paths.dbFile + '-wal')) copyFileSync(paths.dbFile + '-wal', target + '-wal')
  log(`Pre-update backup ${last || '(unknown)'} -> ${app.getVersion()}: ${target}`)
  return target
}

let db: AppDb
let mainWindow: BrowserWindow | null = null
let closingAfterBackup = false

function autoBackupDoneToday(): boolean {
  const today = todayLocal()
  return listBackups(db, 20).some((b) => b.kind === 'auto' && b.at.startsWith(today))
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: 'AA Auto Spares Billing',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize()
    mainWindow?.show()
  })

  // The app never opens other websites inside its window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://wa.me/') || url.startsWith('https://web.whatsapp.com/')) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (isDev && process.env.ELECTRON_RENDERER_URL && url.startsWith(process.env.ELECTRON_RENDERER_URL)) return
    e.preventDefault()
  })

  // Daily automatic backup when the window closes (rule 25).
  mainWindow.on('close', (e) => {
    if (closingAfterBackup || autoBackupDoneToday()) return
    e.preventDefault()
    closingAfterBackup = true
    const ext = getSettings(db).externalBackupFolder
    const folders = ext ? [paths.backupDir, ext] : [paths.backupDir]
    backupNow(db, folders, 'auto')
      .then((made) => log(`Auto backup: ${made.map((m) => m.filePath).join(', ')}`))
      .catch((err) => {
        log('Auto backup failed', err)
        dialog.showErrorBox('Backup failed', `The daily backup could not be made.\n\n${(err as Error).message}`)
      })
      .finally(() => mainWindow?.close())
  })

  if (isDev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    try {
      mkdirSync(paths.dataDir, { recursive: true })
      const preUpdate = backupBeforeUpdate()
      db = openDb({ filename: paths.dbFile, migrationsFolder: paths.migrations })
      if (preUpdate) {
        db.insert(backupLog).values({ filePath: preUpdate, sizeBytes: statSync(preUpdate).size, kind: 'pre_update' }).run()
      }
      writeFileSync(paths.versionFile, app.getVersion())
    } catch (err) {
      log('Could not open the database', err)
      dialog.showErrorBox(
        'Could not open the shop database',
        `${(err as Error).message}\n\nYour data has not been changed. Backups are in:\n${paths.backupDir}`
      )
      app.quit()
      return
    }

    if (!isDev) Menu.setApplicationMenu(null)

    registerIpc({
      db,
      session: createSession(),
      version: app.getVersion(),
      dbPath: paths.dbFile,
      backupFolder: paths.backupDir,
      billsFolder: join(app.getPath('documents'), 'AA Auto Spares Bills'),
      log
    })
    log(`App started v${app.getVersion()}`)
    createWindow()
  })

  app.on('window-all-closed', () => {
    try {
      db?.$client.close()
    } catch (err) {
      log('Error closing database', err)
    }
    app.quit()
  })
}
