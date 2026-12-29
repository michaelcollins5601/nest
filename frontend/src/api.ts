import { useState, useRef, useEffect, useCallback } from 'react'
import type { Snapshot, Context } from './shared'

async function request<T = Snapshot>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch('/api' + path, {
    cache: 'no-store',
    ...init,
    signal: AbortSignal.timeout(
      path === '/import' || path.endsWith('/attachments') ? 120000 : 12000,
    ),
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
  const [externalRevision, setExternalRevision] = useState<number>()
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
      if (current.current && s.revision > current.current.revision)
        setExternalRevision(s.revision)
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
  useEffect(() => {
    let disposed = false
    let checking = false
    // Never advance If-Match under an open editor. A composer drafts a new
    // item, so it can stay mounted while the surrounding list is refreshed.
    const blocked = () =>
      disposed ||
      document.hidden ||
      pending.current > 0 ||
      !!document.querySelector(
        'dialog[open]:not(:has(.matches)), .rename, .note-editor, .cell-input:focus, .cell-error, .is-dragging, :popover-open',
      )
    async function sync() {
      const base = current.current
      if (checking || !base || blocked()) return
      checking = true
      try {
        const { revision } = await request<{ revision: number }>('/revision')
        if (revision <= base.revision || current.current !== base || blocked())
          return
        const next = await request('/state')
        if (
          current.current === base &&
          !blocked() &&
          next.revision > base.revision
        ) {
          setExternalRevision(next.revision)
          apply(next)
        }
      } catch {
        // The next focus or visible tick retries reads. Writes surface their own errors.
      } finally {
        checking = false
      }
    }
    const timer = window.setInterval(sync, 2500)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      disposed = true
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [apply])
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
  return {
    state,
    error,
    setError,
    busy,
    write,
    refresh,
    external: !!state && externalRevision === state.revision,
  }
}
