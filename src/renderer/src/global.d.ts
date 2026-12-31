import type { VaaniAPI } from '@shared/types'

declare global {
  interface Window {
    vaani: VaaniAPI
  }
}

export {}
