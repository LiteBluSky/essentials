/**
 * The phone's stand-in for `@tanstack/react-start` (Metro and tsconfig map
 * it here), so the web app's `src/server/*.functions.ts` run unchanged: a
 * "server function" is just called in-process. Its validator still checks
 * the input first, like the server would.
 */
import type { z } from 'zod'

type Validator = z.ZodType | ((input: unknown) => unknown)

type Call<TIn, TOut> = [TIn] extends [undefined]
  ? (opts?: { data?: undefined; signal?: AbortSignal }) => Promise<TOut>
  : (opts: { data: TIn; signal?: AbortSignal }) => Promise<TOut>

class ServerFn<TIn = undefined, TParsed = undefined> {
  constructor(private readonly check?: Validator) {}

  validator<S extends z.ZodType>(schema: S): ServerFn<z.input<S>, z.output<S>> {
    return new ServerFn<z.input<S>, z.output<S>>(schema)
  }

  handler<TOut>(
    fn: (ctx: { data: TParsed; signal?: AbortSignal }) => TOut | Promise<TOut>,
  ): Call<TIn, Awaited<TOut>> {
    const check = this.check
    const call = async (opts?: { data?: unknown; signal?: AbortSignal }) => {
      const raw = opts?.data
      const data =
        check === undefined
          ? raw
          : typeof check === 'function'
            ? check(raw)
            : check.parse(raw)
      return fn({ data: data as TParsed, signal: opts?.signal })
    }
    return call as Call<TIn, Awaited<TOut>>
  }
}

export function createServerFn(_options?: { method?: 'GET' | 'POST' }) {
  return new ServerFn()
}
