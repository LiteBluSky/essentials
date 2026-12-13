// What the shared server code uses that React Native's AbortSignal lacks.
// Imported first (src/app/_layout.tsx).

type Signal = typeof AbortSignal & {
  timeout?: (ms: number) => AbortSignal
  any?: (signals: Array<AbortSignal>) => AbortSignal
}
const Static = AbortSignal as Signal

if (typeof Static.timeout !== 'function') {
  Static.timeout = (ms: number) => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(new Error('The request timed out')), ms)
    return controller.signal
  }
}

if (typeof Static.any !== 'function') {
  Static.any = (signals: Array<AbortSignal>) => {
    const controller = new AbortController()
    for (const signal of signals) {
      if (signal.aborted) {
        controller.abort(signal.reason)
        break
      }
      signal.addEventListener('abort', () => controller.abort(signal.reason), {
        once: true,
      })
    }
    return controller.signal
  }
}

const proto = AbortSignal.prototype as AbortSignal & {
  throwIfAborted?: () => void
}
if (typeof proto.throwIfAborted !== 'function') {
  proto.throwIfAborted = function (this: AbortSignal) {
    if (this.aborted) {
      throw (this as AbortSignal & { reason?: unknown }).reason ??
        new Error('Aborted')
    }
  }
}

// `Buffer.from(text).toString('base64')`: the one Buffer use in the shared
// code (ntfy titles in reminders.server.ts, for "Send test reminder").
const g = globalThis as { Buffer?: unknown }
if (typeof g.Buffer === 'undefined') {
  g.Buffer = {
    from(text: string) {
      return {
        toString(encoding?: string) {
          if (encoding !== 'base64') return text
          const bytes = new TextEncoder().encode(text)
          let binary = ''
          for (const byte of bytes) binary += String.fromCharCode(byte)
          return btoa(binary)
        },
      }
    },
  }
}
