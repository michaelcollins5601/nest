import { useState, useEffect } from 'react'
import { useNest } from '../shared'

type Match = {
  id: string
  icon: string
  path: string[]
  preview?: {
    field: string | null
    before: string
    match: string
    after: string
  }
}
export default function SearchPanel() {
  const { t, open, state } = useNest()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Match[]>()
  const [error, setError] = useState(false)
  const [selected, select] = useState(0)
  useEffect(() => {
    const ctl = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          '/api/search?q=' + encodeURIComponent(query),
          { signal: ctl.signal },
        )
        if (!response.ok) throw Error()
        const { results } = await response.json()
        if (!ctl.signal.aborted) {
          setResults(results)
          select(0)
          setError(false)
        }
      } catch {
        if (!ctl.signal.aborted) setError(true)
      }
    }, 80)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [query, state.revision])
  return (
    <>
      <h2 id="modal-heading">{t('חיפוש', 'Search')}</h2>
      <input
        className="input w-full"
        dir="auto"
        aria-label={t(
          'חיפוש לפי שם, הערה או שדה טקסט',
          'Search by name, note or text field',
        )}
        placeholder={t(
          'חיפוש לפי שם, הערה או שדה טקסט',
          'Search by name, note or text field',
        )}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setResults(undefined)
          setError(false)
        }}
        onKeyDown={(e) => {
          if (!results?.length || e.nativeEvent.isComposing) return
          if (e.key === 'Enter') open(results[selected].id)
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault()
            const n =
              (selected + (e.key === 'ArrowDown' ? 1 : -1) + results.length) %
              results.length
            select(n)
            document
              .getElementById('match-' + n)
              ?.scrollIntoView({ block: 'nearest' })
          }
        }}
      />
      <div className="matches" aria-busy={!error && !results}>
        {error ? (
          <p role="alert">{t('החיפוש נכשל', 'Search failed')}</p>
        ) : !results ? (
          <p role="status">{t('מחפש…', 'Searching…')}</p>
        ) : results.length ? (
          results.map((hit, i) => (
            <button
              id={'match-' + i}
              key={hit.id}
              className="result"
              title={hit.path.join(' / ')}
              aria-current={selected === i}
              onClick={() => open(hit.id)}
            >
              <bdi>
                {hit.icon} {hit.path.at(-1)}
              </bdi>
              {hit.preview && (
                <span className="match-preview">
                  <bdi>{hit.preview.field ?? t('הערות', 'Notes')}</bdi>
                  {' · '}
                  <bdi>
                    {hit.preview.before}
                    <mark>{hit.preview.match}</mark>
                    {hit.preview.after}
                  </bdi>
                </span>
              )}
              {hit.path.length > 1 && (
                <bdi className="match-path">
                  {hit.path.slice(0, -1).join(' / ')}
                </bdi>
              )}
            </button>
          ))
        ) : (
          <p role="status">{t('אין תוצאות', 'No matches')}</p>
        )}
      </div>
    </>
  )
}
