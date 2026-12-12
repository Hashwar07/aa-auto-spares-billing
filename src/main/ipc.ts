import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { CHANNELS } from '@shared/api'
import { createHandlers, invoke, type HandlerContext } from './handlers'
import { printHtml, saveHtmlAsPdf } from './print/printer'

export type IpcContext = Omit<HandlerContext, 'chooseFolder' | 'saveHtmlAsPdf' | 'printHtml' | 'showFile'>

export function registerIpc(base: IpcContext): void {
  const ctx: HandlerContext = {
    ...base,
    chooseFolder: async () => {
      const opts = {
        title: 'Choose a second backup folder (pen drive or Google Drive folder)',
        properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>
      }
      const win = BrowserWindow.getFocusedWindow()
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
      return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
    },
    saveHtmlAsPdf,
    printHtml,
    showFile: async (path) => {
      shell.showItemInFolder(path)
      return true
    }
  }
  const handlers = createHandlers(ctx)
  for (const channel of CHANNELS) {
    ipcMain.handle(channel, (_event, ...args: unknown[]) => invoke(ctx, handlers, channel, args))
  }
}
