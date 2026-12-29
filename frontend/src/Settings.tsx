import Backup from './features/Backup'
import { useState, useLayoutEffect } from 'react'
import { Sun, Moon, Monitor, Check } from 'lucide-react'
import { useNest } from './shared'
const palettes = [
  'Ember',
  'Espresso',
  'Walnut',
  'Charcoal',
  'Onyx',
  'Midnight',
  'Slate',
  'Graphite',
  'Citrus',
  'Lagoon',
  'Ocean',
  'Iris',
]
function pref(key: string, defaultValue: string) {
  const [value, set] = useState(
    () => localStorage.getItem('nest-' + key) || defaultValue,
  )
  return [
    value,
    (v: string) => {
      localStorage.setItem('nest-' + key, v)
      set(v)
    },
  ] as const
}
export function useSettings() {
  const [savedPalette, setPalette] = pref('palette', 'Ember'),
    [mode, setMode] = pref('mode', 'system'),
    [lang, setLang] = pref('lang', 'he'),
    [density, setDensity] = pref('density', 'normal')
  const palette = palettes.includes(savedPalette) ? savedPalette : 'Ember'
  useLayoutEffect(() => {
    const el = document.documentElement
    el.dir = lang === 'he' ? 'rtl' : 'ltr'
    el.lang = lang
    el.dataset.palette = palette
    el.dataset.density = density
    const media = matchMedia('(prefers-color-scheme: dark)')
    function update() {
      el.style.colorScheme =
        mode === 'system' ? (media.matches ? 'dark' : 'light') : mode
      el.dataset.dark = String(el.style.colorScheme === 'dark')
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [lang, palette, mode, density])
  return {
    palette,
    setPalette,
    mode,
    setMode,
    lang,
    setLang,
    density,
    setDensity,
  }
}
export function Settings({
  prefs: p,
}: {
  prefs: ReturnType<typeof useSettings>
}) {
  const { t } = useNest()
  return (
    <div className="settings">
      <h2 id="modal-heading">{t('הגדרות', 'Settings')}</h2>
      <h3>{t('פלטת צבעים', 'Palette')}</h3>
      <div className="swatches">
        {palettes.map((name) => (
          <button
            key={name}
            aria-pressed={p.palette === name}
            onClick={() => p.setPalette(name)}
          >
            <span data-palette={name} aria-hidden="true">
              {p.palette === name && <Check size={18} />}
            </span>
            {name}
          </button>
        ))}
      </div>
      <h3>{t('מראה', 'Appearance')}</h3>
      <div className="seg">
        {(
          [
            ['light', Sun, t('בהיר', 'Light')],
            ['dark', Moon, t('כהה', 'Dark')],
            ['system', Monitor, t('מערכת', 'System')],
          ] as const
        ).map(([key, Icon, label]) => (
          <button
            key={key}
            aria-pressed={p.mode === key}
            onClick={() => p.setMode(key)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>
      <h3>{t('שפה', 'Language')}</h3>
      <div className="seg">
        <button aria-pressed={p.lang === 'he'} onClick={() => p.setLang('he')}>
          עברית
        </button>
        <button aria-pressed={p.lang === 'en'} onClick={() => p.setLang('en')}>
          English
        </button>
      </div>
      <h3>{t('צפיפות', 'Density')}</h3>
      <div className="seg">
        <button
          aria-pressed={p.density === 'normal'}
          onClick={() => p.setDensity('normal')}
        >
          {t('רגילה', 'Comfortable')}
        </button>
        <button
          aria-pressed={p.density === 'compact'}
          onClick={() => p.setDensity('compact')}
        >
          {t('קומפקטית', 'Compact')}
        </button>
      </div>
      <Backup />
    </div>
  )
}
