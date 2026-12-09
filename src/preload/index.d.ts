import type { ShopApi } from '../shared/api'

declare global {
  interface Window {
    api: ShopApi
  }
}

export {}
