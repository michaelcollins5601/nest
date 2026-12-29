import { type Item, useNest } from '../shared'
import './progress.css'

export default function ItemProgress({
  progress,
  compact = false,
}: {
  progress: Item['progress']
  compact?: boolean
}) {
  const { t } = useNest()
  if (!progress || progress.total <= 0) return null

  const label = t('התקדמות', 'Progress')
  return (
    <div className={compact ? 'item-progress compact' : 'item-progress'}>
      {!compact && <span>{label}</span>}
      <progress aria-label={label} value={progress.done} max={progress.total} />
      <bdi dir="ltr">
        {progress.done} / {progress.total}
      </bdi>
    </div>
  )
}
