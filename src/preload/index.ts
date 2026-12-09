/**
 * The only bridge between the screens and the core. Sandboxed: it can reach
 * nothing but the fixed IPC channels listed in src/shared/api.ts.
 */
import { contextBridge, ipcRenderer } from 'electron'
import type { Channel, ShopApi } from '../shared/api'

const call =
  (channel: Channel) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(channel, ...args)

const api: ShopApi = {
  app: { info: call('app:info') as ShopApi['app']['info'] },
  auth: {
    status: call('auth:status') as ShopApi['auth']['status'],
    setup: call('auth:setup') as ShopApi['auth']['setup'],
    login: call('auth:login') as ShopApi['auth']['login'],
    logout: call('auth:logout') as ShopApi['auth']['logout'],
    resetPassword: call('auth:resetPassword') as ShopApi['auth']['resetPassword']
  },
  settings: {
    get: call('settings:get') as ShopApi['settings']['get'],
    update: call('settings:update') as ShopApi['settings']['update']
  },
  masters: {
    categories: call('masters:categories') as ShopApi['masters']['categories'],
    brands: call('masters:brands') as ShopApi['masters']['brands'],
    units: call('masters:units') as ShopApi['masters']['units'],
    createCategory: call('masters:createCategory') as ShopApi['masters']['createCategory'],
    createBrand: call('masters:createBrand') as ShopApi['masters']['createBrand']
  },
  products: {
    list: call('products:list') as ShopApi['products']['list'],
    create: call('products:create') as ShopApi['products']['create'],
    update: call('products:update') as ShopApi['products']['update'],
    setActive: call('products:setActive') as ShopApi['products']['setActive']
  },
  backup: {
    now: call('backup:now') as ShopApi['backup']['now'],
    list: call('backup:list') as ShopApi['backup']['list'],
    chooseExternalFolder: call('backup:chooseExternalFolder') as ShopApi['backup']['chooseExternalFolder']
  }
}

contextBridge.exposeInMainWorld('api', api)
