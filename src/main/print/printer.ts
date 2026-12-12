/**
 * Render bill HTML in a hidden window, then save as PDF or send to a printer.
 * The hidden window has no preload and no access to the app's data.
 */
import { BrowserWindow } from 'electron'
import { mkdirSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { tmpdir } from 'os'

async function withPage<T>(html: string, fn: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const tmp = join(tmpdir(), `aas-bill-${process.pid}-${Date.now()}.html`)
  writeFileSync(tmp, html, 'utf8')
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
  })
  try {
    await win.loadFile(tmp)
    return await fn(win)
  } finally {
    win.destroy()
    try {
      unlinkSync(tmp)
    } catch {
      // temp file cleanup is best effort
    }
  }
}

export async function saveHtmlAsPdf(html: string, filePath: string): Promise<string> {
  return withPage(html, async (win) => {
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, pdf)
    return filePath
  })
}

export async function printHtml(html: string): Promise<true> {
  return withPage(
    html,
    (win) =>
      new Promise<true>((resolve, reject) => {
        win.webContents.print({ silent: false, printBackground: true, pageSize: 'A4' }, (ok, reason) => {
          if (ok || reason === 'cancelled') resolve(true)
          else reject(new Error(`Printing failed: ${reason}`))
        })
      })
  )
}
