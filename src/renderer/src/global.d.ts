import type { TribunalApi } from '../../shared/types'

declare global {
  interface Window {
    tribunal: TribunalApi
  }
}
