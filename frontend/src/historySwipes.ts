const swipeDistance = 64

function savePosition(nestForward = history.state?.nestForward) {
  history.replaceState(
    {
      ...history.state,
      nestForward,
      focus: document.activeElement?.id,
      top: scrollY,
    },
    '',
  )
}

export function pushPage(url: string) {
  savePosition(true)
  history.pushState({ nestBack: true }, '', url)
}

// Follow the browser's actual history, including reloads and new branches.
function canTravel(step: number) {
  const { navigation } = window as Window & {
    navigation?: {
      currentEntry: NavigationHistoryEntry | null
      entries(): NavigationHistoryEntry[]
    }
  }
  if (navigation?.currentEntry) {
    const next = navigation.currentEntry.index + step
    return navigation.entries()[next]?.sameDocument
  }

  // Older browsers only expose the current entry.
  return step < 0 ? history.state?.nestBack : history.state?.nestForward
}

function travel(dx: number) {
  const step = Math.sign(dx) * (document.documentElement.dir === 'rtl' ? 1 : -1)
  if (!canTravel(step)) return
  savePosition()
  history.go(step)
}

function canSwipe(target: EventTarget | null) {
  if (!(target instanceof Element) || (window.visualViewport?.scale ?? 1) !== 1)
    return false
  if (
    target.closest(
      'input, textarea, select, [contenteditable], .table-scroll, .rules',
    )
  )
    return false
  // The composer caches its draft per page. Other inline editors may lose it.
  return !document.querySelector(
    'main[inert], main[aria-busy=true], dialog[open], :is(:popover-open), .is-dragging, ' +
      '.note-editor, .rename, .cell-error, .cell-input:focus, .rules input:focus',
  )
}

// The pointer stays over the sidebar after opening a page from the tree.
// Share one gesture lock across the sidebar and page, even through popstate.
export function historySwipes(shell: HTMLElement | null) {
  if (!shell) return
  // Let macOS and the browser own the complete two-finger gesture, including
  // direction, cancellation and momentum. iPad can also report MacIntel.
  if (navigator.platform.startsWith('Mac') && navigator.maxTouchPoints === 0)
    return

  document.documentElement.classList.add('custom-swipes')
  const controller = new AbortController()
  const { signal } = controller
  let touch: Touch | undefined
  let started = 0

  function cancel() {
    touch = undefined
  }
  function start(e: TouchEvent) {
    cancel()
    if (e.touches.length !== 1 || !canSwipe(e.target)) return
    if (e.target instanceof Element && e.target.closest('.board-open')) return
    touch = e.touches[0]
    started = e.timeStamp
  }
  function move(e: TouchEvent) {
    if (!touch) return
    if (e.touches.length !== 1) return cancel()
    const point = e.touches[0]
    const dy = Math.abs(point.clientY - touch.clientY)
    if (dy > 10 && dy > Math.abs(point.clientX - touch.clientX)) cancel()
  }
  function end(e: TouchEvent) {
    const origin = touch
    cancel()
    if (!origin || e.touches.length || e.timeStamp - started > 700) return
    const point = e.changedTouches[0]
    const dx = point.clientX - origin.clientX
    const dy = point.clientY - origin.clientY
    if (
      point.identifier !== origin.identifier ||
      Math.abs(dx) < Math.max(swipeDistance, 2 * Math.abs(dy))
    )
      return
    if (e.defaultPrevented || !canSwipe(e.target)) return
    if (e.cancelable) e.preventDefault()
    travel(dx)
  }

  // Ignore momentum in the same direction, but let a full reverse swipe
  // go back immediately, even if the first swipe reached a history boundary.
  let lastWheel = -Infinity
  let wheelX = 0,
    wheelY = 0
  let direction = 0
  let locked = false
  function wheel(e: WheelEvent) {
    if (e.timeStamp - lastWheel > 200) {
      wheelX = wheelY = 0
      direction = 0
      locked = !canSwipe(e.target)
    }
    lastWheel = e.timeStamp
    if (locked) return
    if (
      e.defaultPrevented ||
      e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey
    ) {
      locked = true
      return
    }
    if (direction && Math.sign(e.deltaX) === direction) {
      wheelX = wheelY = 0
      return
    }
    wheelX += e.deltaX
    wheelY += Math.abs(e.deltaY)
    if (Math.abs(wheelX) <= 2 * wheelY) {
      if (wheelY > 18) locked = true
      return
    }
    if (e.cancelable) e.preventDefault()
    if (Math.abs(wheelX) >= swipeDistance) {
      direction = Math.sign(wheelX)
      if (canSwipe(e.target)) travel(-wheelX)
      wheelX = wheelY = 0
    }
  }

  shell.addEventListener('touchstart', start, { signal, passive: true })
  shell.addEventListener('touchmove', move, { signal, passive: true })
  shell.addEventListener('touchend', end, { signal, passive: false })
  shell.addEventListener('touchcancel', cancel, { signal })
  shell.addEventListener('dragstart', cancel, { signal })
  shell.addEventListener('wheel', wheel, { signal, passive: false })
  return () => {
    controller.abort()
    document.documentElement.classList.remove('custom-swipes')
  }
}
