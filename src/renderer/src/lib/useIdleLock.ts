import { useEffect } from 'react'
import { unwrap } from './utils'

/** Log out after the idle time set in Settings (0 = never). */
export function useIdleLock(active: boolean, onLock: () => void): void {
  useEffect(() => {
    if (!active) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let minutes = 15
    let cancelled = false

    const reset = () => {
      if (timer) clearTimeout(timer)
      if (minutes > 0) timer = setTimeout(onLock, minutes * 60_000)
    }

    unwrap(window.api.settings.get())
      .then((s) => {
        if (cancelled) return
        minutes = s.idleLockMinutes
        reset()
      })
      .catch(() => reset())

    const events = ['mousemove', 'keydown', 'mousedown', 'wheel'] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [active, onLock])
}
