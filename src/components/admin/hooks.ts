'use client'

import { useEffect, useState } from 'react'

type Res<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>

/** Devuelve las filas o lanza el error de Supabase (que las políticas RLS pueden generar). */
export async function rows<T>(b: Res<T[]>): Promise<T[]> {
  const r = await b
  if (r.error) throw new Error(r.error.message)
  return r.data ?? []
}

export async function one<T>(b: Res<T>): Promise<T> {
  const r = await b
  if (r.error) throw new Error(r.error.message)
  return r.data as T
}

export async function run(b: PromiseLike<{ error: { message: string } | null }>): Promise<void> {
  const r = await b
  if (r.error) throw new Error(r.error.message)
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let cancel = false
    setLoading(true)
    fn()
      .then((d) => {
        if (!cancel) {
          setData(d)
          setError(null)
        }
      })
      .catch((e: unknown) => {
        if (!cancel) setError(errMsg(e))
      })
      .finally(() => {
        if (!cancel) setLoading(false)
      })
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  return { data, loading, error, reload: () => setTick((t) => t + 1) }
}
