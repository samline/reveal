import {
  autoInit,
  isBrowser,
  noop,
  onReducedMotionChange,
  prefersReducedMotion,
  readBoolean,
  readEnum,
  readNumber,
  readString,
  resolveElements,
  type AutoInitController,
  type ElementTarget,
} from '@samline/internal'
import { observeVisibility } from '@samline/is-visible'
import {
  type RevealState,
  type RevealOptions,
  type AutoRevealOptions,
  type RevealSplit,
  type RevealStaggerEase,
  type RevealStaggerFrom,
  type StaggerCell,
  ATTRIBUTE,
  STATE_ATTRIBUTE,
  SCRUB_ATTRIBUTE,
  STAGGER_ATTRIBUTE,
  STAGGER_FROM_ATTRIBUTE,
  STAGGER_GRID_ATTRIBUTE,
  STAGGER_EASE_ATTRIBUTE,
  STAGGER_MAX_ATTRIBUTE,
  SPLIT_ATTRIBUTE,
  SPLIT_STAGGER_ATTRIBUTE,
  SPLIT_MAX_ATTRIBUTE,
  REVEAL_SPLIT,
  REVEAL_STAGGER_EASE,
  REVEAL_STAGGER_FROM,
  EASING_ATTRIBUTE,
  THRESHOLD_ATTRIBUTE,
  MARGIN_ATTRIBUTE,
  MEDIA_ATTRIBUTE,
  REDUCED_ATTRIBUTE,
  DEFAULT_ROOT_MARGIN,
  EVENT_PREFIX,
  isEffectList,
  isEasingPreset,
  toMilliseconds,
  ms,
  staggerDelays,
  clusterIndexes,
} from '../core/reveal.js'
import { splitText, type SplitResult } from './split.js'

const SPLIT_ACTIVE_ATTRIBUTE = 'data-reveal-split-active'

const setState = (element: Element, state: RevealState) =>
  element.setAttribute(STATE_ATTRIBUTE, state)

/** Longest duration + delay among the element's computed transitions. */
const transitionTime = (element: Element): number => {
  const style = getComputedStyle(element)
  const durations = toMilliseconds(style.transitionDuration)
  const delays = toMilliseconds(style.transitionDelay)
  return durations.reduce((max, duration, i) => Math.max(max, duration + (delays[i] ?? 0)), 0)
}

/* ------------------------------------------------------------------------ */
/* Cascade: elements revealed in the same frame are staggered together.      */
/* ------------------------------------------------------------------------ */

interface Cascade {
  stagger: number
  from: RevealStaggerFrom
  grid: boolean
  ease: RevealStaggerEase
  max: number
}

interface Tracked {
  element: Element
  /** Elements with the same group cascade together. */
  group: Element | string
  cascade: Cascade
  baseDelay: number
  resetDelay: () => void
  /** `false` once the call that queued it was destroyed. */
  alive: () => boolean
  start: () => void
}

let queue: Tracked[] = []
let scheduled = false

const byDocumentOrder = (a: Tracked, b: Tracked) =>
  a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1

/** Layout position of an element: its offsets added up the `offsetParent` chain. */
const position = (element: HTMLElement) => {
  let top = 0
  let left = 0
  for (
    let node: HTMLElement | null = element;
    node;
    node = node.offsetParent as HTMLElement | null
  ) {
    top += node.offsetTop
    left += node.offsetLeft
  }
  return { top, left }
}

/** Row and column of each element; the pending translate is ignored. */
const cellsOf = (items: Tracked[]): StaggerCell[] => {
  const spots = items.map(item => position(item.element as HTMLElement))
  const cols = clusterIndexes(spots.map(spot => spot.left))
  return clusterIndexes(spots.map(spot => spot.top)).map((row, i) => ({ row, col: cols[i]! }))
}

const flush = () => {
  scheduled = false
  const batch = queue.filter(item => item.alive()).sort(byDocumentOrder)
  queue = []
  const groups = new Map<Element | string, Tracked[]>()
  for (const item of batch) groups.set(item.group, [...(groups.get(item.group) ?? []), item])
  // Measure every group before writing any style, so layout is read once.
  const plans = [...groups.values()].map(items => {
    const { stagger, from, grid, ease, max } = items[0]!.cascade
    return {
      items,
      delays:
        stagger > 0
          ? staggerDelays(items.length, {
              stagger,
              from,
              ease,
              max,
              ...(grid && { cells: cellsOf(items) }),
            })
          : null,
    }
  })
  plans.forEach(({ items, delays }) =>
    items.forEach((item, i) => {
      if (!delays) return
      // Whoever goes first goes back to its own delay: a `repeat` element
      // revealed alone later must not keep the cascade delay of an earlier batch.
      if (delays[i]! <= 0) item.resetDelay()
      else
        (item.element as HTMLElement).style.setProperty(
          '--reveal-delay',
          ms(item.baseDelay + delays[i]!)
        )
    })
  )
  for (const item of batch) if (item.alive()) item.start()
}

const enqueue = (item: Tracked) => {
  queue.push(item)
  if (scheduled) return
  scheduled = true
  queueMicrotask(flush)
}

/* ------------------------------------------------------------------------ */

interface ElementSetup {
  repeat: boolean
  threshold: number
  margin: string
  /** Media query that must match for the element to animate (empty: always). */
  media: string
  /** What reduced motion does for this element. */
  fade: boolean
  group: Element | string
  cascade: Cascade
  baseDelay: number
  resetDelay: () => void
  /** Splits the text into segments the first time it is called. */
  split: () => void
  /** The segment that finishes last, once split. */
  lastSegment: () => Element | null
  restore: () => void
}

/** Apply per-element settings (attribute first, then options). Returns how to undo them. */
const prepare = (element: HTMLElement, options: RevealOptions): ElementSetup => {
  const undo: Array<() => void> = []

  const setAttr = (name: string, value: string) => {
    const previous = element.getAttribute(name)
    element.setAttribute(name, value)
    undo.push(() =>
      previous === null ? element.removeAttribute(name) : element.setAttribute(name, previous)
    )
  }

  if (!isEffectList(element.getAttribute(ATTRIBUTE))) setAttr(ATTRIBUTE, options.effect ?? 'up')

  const setVar = (name: string, value: string | null) => {
    if (value === null) return
    const previous = element.style.getPropertyValue(name)
    element.style.setProperty(name, value)
    undo.push(() =>
      previous ? element.style.setProperty(name, previous) : element.style.removeProperty(name)
    )
  }

  const duration = readNumber(element, 'data-reveal-duration', options.duration ?? Number.NaN)
  const delay = readNumber(element, 'data-reveal-delay', options.delay ?? Number.NaN)
  const distance = readString(element, 'data-reveal-distance', options.distance ?? '')
  setVar('--reveal-duration', Number.isFinite(duration) ? ms(duration) : null)
  setVar('--reveal-delay', Number.isFinite(delay) ? ms(delay) : null)
  setVar('--reveal-distance', distance || null)

  // A preset is applied through its attribute (the CSS maps it); anything
  // else is a CSS timing function set inline.
  const easingAttr = (element.getAttribute(EASING_ATTRIBUTE) ?? '').trim()
  const easing = easingAttr || (options.easing ?? '').trim()
  if (isEasingPreset(easing)) {
    if (!easingAttr) setAttr(EASING_ATTRIBUTE, easing)
  } else setVar('--reveal-easing', easing || null)

  if (options.reducedMotion === 'fade' && !element.hasAttribute(REDUCED_ATTRIBUTE))
    setAttr(REDUCED_ATTRIBUTE, 'fade')

  // `--reveal-delay` may also come from your CSS; the cascade adds to it.
  const inlineDelay = element.style.getPropertyValue('--reveal-delay')
  const resetDelay = () =>
    inlineDelay
      ? element.style.setProperty('--reveal-delay', inlineDelay)
      : element.style.removeProperty('--reveal-delay')
  undo.push(resetDelay)

  // Elements cascade with the others of their closest `data-reveal-stagger`
  // container, or with the other elements of calls using the same `stagger`.
  const staggerHost = element.closest(`[${STAGGER_ATTRIBUTE}]`)
  // Without a container nothing is read: an empty element returns the options.
  const source = staggerHost ?? document.createElement('div')
  const cascade: Cascade = {
    stagger: Math.max(0, readNumber(source, STAGGER_ATTRIBUTE, options.stagger ?? 0)),
    from: readEnum(
      source,
      STAGGER_FROM_ATTRIBUTE,
      REVEAL_STAGGER_FROM,
      options.staggerFrom ?? 'start'
    ),
    grid: readBoolean(source, STAGGER_GRID_ATTRIBUTE, options.staggerGrid ?? false),
    ease: readEnum(
      source,
      STAGGER_EASE_ATTRIBUTE,
      REVEAL_STAGGER_EASE,
      options.staggerEase ?? 'linear'
    ),
    max: readNumber(source, STAGGER_MAX_ATTRIBUTE, options.staggerMax ?? 0),
  }
  // Split text: done lazily (see `split` below) so content that is never
  // hidden is never touched.
  const mode = readEnum<RevealSplit | ''>(
    element,
    SPLIT_ATTRIBUTE,
    ['', ...REVEAL_SPLIT],
    options.split ?? ''
  )
  let splitDone: SplitResult | null = null
  let attempted = false
  const split = () => {
    if (!mode || attempted) return
    attempted = true
    splitDone = splitText(element, mode)
    if (!splitDone) return
    element.setAttribute(SPLIT_ACTIVE_ATTRIBUTE, splitDone.mode)
    // The CSS spaces the pieces: min(step, max / (count - 1)).
    const step = readNumber(element, SPLIT_STAGGER_ATTRIBUTE, Number.NaN)
    const limit = readNumber(element, SPLIT_MAX_ATTRIBUTE, Number.NaN)
    setVar('--reveal-split-count', String(splitDone.count))
    setVar('--reveal-split-stagger', Number.isFinite(step) ? ms(step) : null)
    // `0` means no cap.
    setVar('--reveal-split-max', Number.isFinite(limit) ? ms(limit > 0 ? limit : 9999999) : null)
  }
  undo.push(() => {
    splitDone?.restore()
    element.removeAttribute(SPLIT_ACTIVE_ATTRIBUTE)
  })

  const baseDelay =
    toMilliseconds(getComputedStyle(element).getPropertyValue('--reveal-delay') || '0ms')[0] ?? 0

  return {
    repeat: readBoolean(element, 'data-reveal-repeat', options.repeat ?? false),
    threshold: Math.min(
      1,
      Math.max(0, readNumber(element, THRESHOLD_ATTRIBUTE, options.threshold ?? 0))
    ),
    margin: readString(element, MARGIN_ATTRIBUTE, options.rootMargin ?? DEFAULT_ROOT_MARGIN),
    media: readString(element, MEDIA_ATTRIBUTE, options.media ?? '').trim(),
    fade: element.getAttribute(REDUCED_ATTRIBUTE) === 'fade',
    group: staggerHost ?? JSON.stringify(cascade),
    cascade,
    baseDelay: Number.isFinite(delay) ? delay : baseDelay,
    resetDelay,
    split,
    lastSegment: () => splitDone?.last ?? null,
    restore: () => {
      undo.reverse().forEach(fn => fn())
      element.getAttribute('style') || element.removeAttribute('style')
    },
  }
}

/**
 * Reveal elements as they scroll into view.
 *
 * - Elements that are already in view (or above it) on load are never
 *   hidden, so the first paint never flickers.
 * - Elements below the fold are hidden (`data-reveal-state="pending"`) and
 *   revealed with a CSS transition when they enter.
 * - With reduced motion, everything stays visible (or only fades with
 *   `reducedMotion: 'fade'`).
 * - `data-reveal-scrub` elements are left to CSS.
 * - Safe without a DOM: returns a no-op cleanup.
 *
 * An observer option the browser rejects (such as an invalid `rootMargin`)
 * makes the call undo what it added and return a no-op, leaving content visible.
 *
 * Load `@samline/reveal/style.css` for the effects. Returns a cleanup that
 * stops observing and removes everything the call added.
 */
export const reveal = (
  target: ElementTarget = `[${ATTRIBUTE}]`,
  options: RevealOptions = {}
): (() => void) => {
  if (!isBrowser()) return noop

  const elements = resolveElements(target).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement &&
      !element.hasAttribute(SCRUB_ATTRIBUTE) &&
      // Never the pieces of a split (a selector such as `span` would match them).
      !element.closest('[data-reveal-split-visual], [data-reveal-split-text]')
  )
  if (elements.length === 0) return noop

  const { onReveal, onRevealed, onHide } = options
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const cleanups: Array<() => void> = []
  const pending = new Set<HTMLElement>()
  const groups = new Map<
    string,
    { repeat: boolean; margin: string; threshold: number; elements: HTMLElement[] }
  >()
  const setups = new Map<HTMLElement, ElementSetup>()
  const lists = new Map<string, MediaQueryList | null>()
  let active = true

  // An invalid `data-reveal-margin` would make the observer throw: use the option instead.
  const fallbackMargin = options.rootMargin ?? DEFAULT_ROOT_MARGIN
  const margins = new Map<string, boolean>()
  const validMargin = (margin: string) => {
    if (margin === fallbackMargin) return true
    if (!margins.has(margin)) {
      try {
        new IntersectionObserver(noop, { rootMargin: margin }).disconnect()
        margins.set(margin, true)
      } catch {
        margins.set(margin, false)
      }
    }
    return margins.get(margin)!
  }

  for (const element of elements) {
    const setup = prepare(element, options)
    setups.set(element, setup)
    const margin = validMargin(setup.margin) ? setup.margin : fallbackMargin
    const key = `${setup.repeat}|${margin}|${setup.threshold}`
    const group = groups.get(key) ?? {
      repeat: setup.repeat,
      margin,
      threshold: setup.threshold,
      elements: [],
    }
    group.elements.push(element)
    groups.set(key, group)
  }

  const notify = (element: Element, name: 'show' | 'end' | 'hide', animated: boolean) => {
    if (!active) return
    if (name === 'show') onReveal?.(element)
    else if (name === 'end') onRevealed?.(element)
    else onHide?.(element)
    element.dispatchEvent(
      new CustomEvent(EVENT_PREFIX + name, { bubbles: true, detail: { animated } })
    )
  }

  const list = (query: string) => {
    if (!lists.has(query))
      lists.set(query, typeof window.matchMedia === 'function' ? window.matchMedia(query) : null)
    return lists.get(query) ?? null
  }

  /** Elements that are shown as is: reduced motion (in `show` mode) or a media query that does not match. */
  const isStatic = (element: HTMLElement) => {
    const { media, fade } = setups.get(element)!
    return (prefersReducedMotion() && !fade) || (media !== '' && !(list(media)?.matches ?? true))
  }

  /** Becomes `revealed` without a transition. */
  const showNow = (element: HTMLElement) => {
    setState(element, 'revealed')
    notify(element, 'show', false)
    notify(element, 'end', false)
  }

  const finish = (element: HTMLElement) => {
    const last = setups.get(element)!.lastSegment()
    const timer = setTimeout(
      () => {
        timers.delete(timer)
        if (active && element.getAttribute(STATE_ATTRIBUTE) === 'revealing') {
          setState(element, 'revealed')
          notify(element, 'end', true)
        }
      },
      Math.max(transitionTime(element), last ? transitionTime(last) : 0) + 50
    )
    timers.add(timer)
  }

  const show = (element: HTMLElement) => {
    pending.delete(element)
    const setup = setups.get(element)!
    enqueue({
      element,
      group: setup.group,
      cascade: setup.cascade,
      baseDelay: setup.baseDelay,
      resetDelay: setup.resetDelay,
      alive: () => active,
      start: () => {
        if (!active || element.getAttribute(STATE_ATTRIBUTE) !== 'pending') return
        setState(element, 'revealing')
        notify(element, 'show', true)
        finish(element)
      },
    })
  }

  const hide = (element: HTMLElement) => {
    setups.get(element)!.split()
    setState(element, 'pending')
    pending.add(element)
  }

  const showAllNow = () =>
    pending.forEach(element => {
      if (!isStatic(element)) return
      pending.delete(element)
      showNow(element)
    })

  const destroy = () => {
    if (!active) return
    active = false
    cleanups.forEach(cleanup => cleanup())
    timers.forEach(clearTimeout)
    timers.clear()
    pending.clear()
    setups.forEach((setup, element) => {
      element.removeAttribute(STATE_ATTRIBUTE)
      try {
        setup.restore()
      } catch {
        // One element that cannot be restored must not stop the others.
      }
    })
  }

  try {
    groups.forEach(({ repeat, margin, threshold, elements: members }) => {
      const seen = new WeakSet<Element>()

      cleanups.push(
        observeVisibility(members, {
          root: options.root ?? null,
          rootMargin: margin,
          threshold,
          once: !repeat,
          inOut: repeat,
          onChange: (entry, target) => {
            const element = target as HTMLElement
            if (seen.has(element)) return
            seen.add(element)
            if (entry.isIntersecting) return
            const bottom = entry.rootBounds?.bottom ?? window.innerHeight
            const below = entry.boundingClientRect.top >= bottom
            // Content above the viewport is only hidden when it will be
            // revealed again on the way back (`repeat`).
            if (!isStatic(element) && (below || repeat) && entry.boundingClientRect.height > 0)
              hide(element)
            else showNow(element)
          },
          visible: (_, target) => {
            const element = target as HTMLElement
            if (element.getAttribute(STATE_ATTRIBUTE) === 'pending') show(element)
            else if (!element.hasAttribute(STATE_ATTRIBUTE)) showNow(element) // in view on load
          },
          notVisible: (_, target) => {
            const element = target as HTMLElement
            if (isStatic(element)) return
            hide(element)
            notify(element, 'hide', false)
          },
        })
      )
    })

    cleanups.push(
      onReducedMotionChange(isReduced => {
        if (isReduced) showAllNow()
      })
    )

    // A query that stops matching shows what it governs right away. When it
    // starts matching again, revealed elements stay as they are.
    new Set([...setups.values()].map(setup => setup.media)).forEach(query => {
      const mediaList = query ? list(query) : null
      if (!mediaList) return
      const onChange = () => {
        if (!active || mediaList.matches) return
        setups.forEach((setup, element) => {
          if (setup.media !== query) return
          const current = element.getAttribute(STATE_ATTRIBUTE)
          if (current === 'pending') {
            pending.delete(element)
            showNow(element)
          } else if (current === 'revealing') {
            setState(element, 'revealed')
            notify(element, 'end', false)
          }
        })
      }
      mediaList.addEventListener('change', onChange)
      cleanups.push(() => mediaList.removeEventListener('change', onChange))
    })
  } catch {
    // The observer rejected `rootMargin` (or another option): undo everything
    // this call added and leave the content visible instead of throwing.
    destroy()
    return noop
  }

  return destroy
}

/**
 * Reveal every `[data-reveal]` element in `scope`, including elements added
 * later (AJAX content, framework swaps), and clean up elements that are
 * removed. Returns a controller with `refresh()` and `destroy()`.
 */
export const autoReveal = ({
  selector = `[${ATTRIBUTE}]`,
  scope,
  observe = true,
  ...options
}: AutoRevealOptions = {}): AutoInitController => {
  return autoInit({
    selector,
    observe,
    ...(scope && { root: scope }),
    init: element => reveal(element, options),
  })
}
