/**
 * The only bridge between the screens and the core. Sandboxed: it exposes exactly
 * the calls listed in API_METHODS (src/shared/api.ts) and nothing else.
 */
import { contextBridge, ipcRenderer } from 'electron'
import { API_METHODS, type ShopApi } from '../shared/api'

const api: Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>> = {}
for (const [ns, methods] of Object.entries(API_METHODS)) {
  api[ns] = {}
  for (const m of methods) {
    api[ns][m] = (...args: unknown[]) => ipcRenderer.invoke(`${ns}:${m}`, ...args)
  }
}

contextBridge.exposeInMainWorld('api', api as unknown as ShopApi)
