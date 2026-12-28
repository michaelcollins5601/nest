import { useState, useRef, useEffect, useCallback } from 'react'
import type { Snapshot, Context } from './shared'

async function request(path: string, init?: RequestInit): Promise<Snapshot> {
  const response = await fetch('/api' + path, {
    cache: 'no-store',
    ...init,
    signal: AbortSignal.timeout(12000),
  })
  const result = await response.json()
  if (!response.ok)
    throw new Error(
      response.status === 409
        ? 'conflict'
        : typeof result.detail === 'string'
          ? result.detail
          : 'Invalid input',
    )
  return result
}
export function useServer() {
  const [state, setState] = useState<Snapshot>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const current = useRef<Snapshot | undefined>(undefined)
  const queue = useRef(Promise.resolve())
  const pending = useRef(0)
  const epoch = useRef(0)
  const apply = useCallback((s: Snapshot) => {
    if (!current.current || s.revision >= current.current.revision) {
      current.current = s
      setState(s)
    }
  }, [])
  const refresh = useCallback(async () => {
    try {
      const s = await request('/state')
      apply(s)
      return s
    } catch {
      setError('offline')
      return null
    }
  }, [apply])
  useEffect(() => {
    void refresh()
  }, [refresh])
  const write = useCallback<Context['write']>(
    (path, body, method = 'POST') => {
      const start = epoch.current
      pending.current++
      setBusy(true)
      const job = queue.current
        .then(async () => {
          if (!current.current || start !== epoch.current) return null
          try {
            const result = await request(path, {
              method,
              headers: {
                'Content-Type': 'application/json',
                'If-Match': String(current.current.revision),
              },
              body: JSON.stringify(body),
            })
            apply(result)
            setError('')
            return result
          } catch (e) {
            epoch.current++
            const server = await refresh()
            if (!server) return null
            if (
              path === '/items' &&
              server.items.some((x) => x.id === (body as { id?: string }).id)
            )
              return server
            setError(
              e instanceof Error &&
                !(e instanceof TypeError) &&
                e.name === 'Error'
                ? e.message
                : 'uncertain',
            )
            return null
          }
        })
        .finally(() => {
          if (!--pending.current) setBusy(false)
        })
      queue.current = job.then(() => {})
      return job
    },
    [refresh, apply],
  )
  return { state, error, setError, busy, write, refresh }
}
