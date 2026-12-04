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
  type ElementTarget,
} from '@samline/internal'
import { observeVisibility } from '@samline/is-visible'
import {
  type RevealState,
  type RevealOptions,
  type AutoRevealOptions,
  type RevealController,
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

const stateOf = (element: Element) => element.getAttribute(STATE_ATTRIBUTE)

/** A callback that throws must never break the page or the other elements. */
const report = (error: unknown) => {
  const native = (globalThis as { reportError?: (error: unknown) => void }).reportError
  if (typeof native === 'function') native(error)
  else
    queueMicrotask(() => {
      throw error
    })
}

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
  /** The call that queued it: an element can be queued once per call. */
  owner: object
  /** The element's current settings (they can change while it waits). */
  setup: () => ElementSetup
  /** `false` once it was hidden again or its call was destroyed. */
  alive: () => boolean
  start: () => void
  /** Waits for the transition to end; runs once every state of the batch is set. */
  finish: () => void
}

let queue: Tracked[] = []
let scheduled = false
/** A manual `hide()` happened: commit the hidden style before transitions start. */
let hiddenByHand = false
/** Cascade delays are written: a rebuild made by a callback must keep them. */
let starting = false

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
  if (hiddenByHand && batch.length > 0) {
    hiddenByHand = false
    void document.documentElement.offsetHeight
  }
  const groups = new Map<Element | string, Tracked[]>()
  for (const item of batch) {
    const { group } = item.setup()
    groups.set(group, [...(groups.get(group) ?? []), item])
  }
  // Measure every group before writing any style, so layout is read once.
  const plans = [...groups.values()].map(items => {
    const { stagger, from, grid, ease, max } = items[0]!.setup().cascade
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
      const { baseDelay, resetDelay } = item.setup()
      // Whoever goes first goes back to its own delay: a `repeat` element
      // revealed alone later must not keep the cascade delay of an earlier batch.
      if (delays[i]! <= 0) resetDelay()
      else
        (item.element as HTMLElement).style.setProperty(
          '--reveal-delay',
          ms(baseDelay + delays[i]!)
        )
    })
  )
  starting = true
  for (const item of batch) if (item.alive()) item.start()
  starting = false
  for (const item of batch) item.finish()
}

const enqueue = (item: Tracked) => {
  queue = [
    ...queue.filter(({ element, owner }) => element !== item.element || owner !== item.owner),
    item,
  ]
  if (scheduled) return
  scheduled = true
  queueMicrotask(flush)
}

/* ------------------------------------------------------------------------ */

/** What the split of an element keeps across `update()` and `refresh()`. */
interface SplitMemo {
  done: SplitResult | null
  tried: boolean
  undo: Array<() => void>
}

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
  memo: SplitMemo
  /** Splits the text into segments the first time it is called. */
  split: () => void
  /** The segment that finishes last, once split. */
  lastSegment: () => Element | null
  /** Undo everything; `keepSplit` leaves the split pieces (and their variables) in place. */
  restore: (keepSplit?: boolean) => void
}

/** Read stagger settings from an element without a container: nothing is found, the options apply. */
let blank: HTMLElement | undefined

/** Apply per-element settings (attribute first, then preset, then options). Returns how to undo them. */
const prepare = (
  element: HTMLElement,
  base: RevealOptions,
  memo: SplitMemo = { done: null, tried: false, undo: [] }
): ElementSetup => {
  const undo: Array<() => void> = []

  const setAttr = (name: string, value: string) => {
    const previous = element.getAttribute(name)
    element.setAttribute(name, value)
    undo.push(() =>
      previous === null ? element.removeAttribute(name) : element.setAttribute(name, previous)
    )
  }

  // An empty `data-reveal` takes the effect; a preset name takes its options;
  // any other value is an effect of your own CSS and stays.
  const name = (element.getAttribute(ATTRIBUTE) ?? '').trim()
  const preset =
    name && Object.prototype.hasOwnProperty.call(base.presets ?? {}, name)
      ? base.presets![name]
      : undefined
  const options: RevealOptions = { ...base, ...preset }
  if (!name || preset) setAttr(ATTRIBUTE, options.effect ?? 'up')

  const setVar = (name: string, value: string | null, list = undo) => {
    if (value === null) return
    const previous = element.style.getPropertyValue(name)
    element.style.setProperty(name, value)
    list.push(() =>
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
  const source = staggerHost ?? (blank ??= document.createElement('div'))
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
  const split = () => {
    if (!mode || memo.tried) return
    memo.tried = true
    memo.done = splitText(element, mode)
    if (!memo.done) return
    element.setAttribute(SPLIT_ACTIVE_ATTRIBUTE, memo.done.mode)
    // The CSS spaces the pieces: min(step, max / (count - 1)).
    const step = readNumber(element, SPLIT_STAGGER_ATTRIBUTE, Number.NaN)
    const limit = readNumber(element, SPLIT_MAX_ATTRIBUTE, Number.NaN)
    setVar('--reveal-split-count', String(memo.done.count), memo.undo)
    setVar('--reveal-split-stagger', Number.isFinite(step) ? ms(step) : null, memo.undo)
    // `0` means no cap.
    setVar(
      '--reveal-split-max',
      Number.isFinite(limit) ? ms(limit > 0 ? limit : 9999999) : null,
      memo.undo
    )
  }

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
    memo,
    split,
    lastSegment: () => memo.done?.last ?? null,
    restore: (keepSplit = false) => {
      undo
        .splice(0)
        .reverse()
        .forEach(fn => fn())
      if (!keepSplit) {
        memo.undo
          .splice(0)
          .reverse()
          .forEach(fn => fn())
        memo.done?.restore()
        memo.done = null
        element.removeAttribute(SPLIT_ACTIVE_ATTRIBUTE)
      }
      element.getAttribute('style') || element.removeAttribute('style')
    },
  }
}

/** An element under the control of one `reveal()` call. */
interface Entry extends ElementSetup {
  /** Stops observing the element. */
  watcher: (() => void) | null
  /** Ends the transition. */
  timer: ReturnType<typeof setTimeout> | undefined
  /** Hidden by `hide()` while in view: stays hidden until it leaves and enters again. */
  held: boolean
  /** The observer reported on it once. */
  seen: boolean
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
 * - Safe without a DOM: returns a controller whose methods do nothing.
 *
 * An observer option the browser rejects (such as an invalid `rootMargin`)
 * makes the call undo what it added and return a destroyed controller,
 * leaving content visible.
 *
 * Load `@samline/reveal/style.css` for the effects. Returns a controller:
 * `show`, `hide`, `update`, `refresh`, `finished` and `destroy`, which stops
 * observing and removes everything the call added.
 */
export const reveal = (
  target: ElementTarget = `[${ATTRIBUTE}]`,
  options: RevealOptions = {}
): RevealController => {
  let opts = options
  // Without a DOM the controller starts destroyed: every method is a no-op.
  let active = isBrowser()
  const entries = new Map<HTMLElement, Entry>()
  // Queued or revealing: what `finished()` waits for.
  const inflight = new Set<HTMLElement>()
  const lists = new Map<string, MediaQueryList | null>()
  const margins = new Map<string, boolean>()
  let waiters: Array<() => void> = []
  let unwatchMedia: Array<() => void> = []

  const resolve = () =>
    resolveElements(target).filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement &&
        !element.hasAttribute(SCRUB_ATTRIBUTE) &&
        // Never the pieces of a split (a selector such as `span` would match them).
        !element.closest('[data-reveal-split-visual], [data-reveal-split-text]')
    )

  // An invalid `data-reveal-margin` would make the observer throw: use the option instead.
  const validMargin = (margin: string) => {
    if (margin === (opts.rootMargin ?? DEFAULT_ROOT_MARGIN)) return true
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

  /** Calls back and dispatches the event. `false` when a callback released the element. */
  const notify = (element: HTMLElement, name: 'show' | 'end' | 'hide', animated: boolean) => {
    if (!entries.has(element)) return false
    try {
      ;({ show: opts.onShow, end: opts.onEnd, hide: opts.onHide })[name]?.(element)
    } catch (error) {
      report(error)
    }
    if (!entries.has(element)) return false
    element.dispatchEvent(
      new CustomEvent(EVENT_PREFIX + name, { bubbles: true, detail: { animated } })
    )
    return entries.has(element)
  }

  const list = (query: string) => {
    if (!lists.has(query))
      lists.set(query, typeof window.matchMedia === 'function' ? window.matchMedia(query) : null)
    return lists.get(query) ?? null
  }

  /** Elements that are shown as is: reduced motion (in `show` mode) or a media query that does not match. */
  const isStatic = (element: HTMLElement) => {
    const { media, fade } = entries.get(element)!
    return (prefersReducedMotion() && !fade) || (media !== '' && !(list(media)?.matches ?? true))
  }

  /** No longer queued or revealing; resolves `finished()` once nothing is. */
  const settle = (element: HTMLElement) => {
    clearTimeout(entries.get(element)?.timer)
    inflight.delete(element)
    if (inflight.size === 0) waiters.splice(0).forEach(done => done())
  }

  /** Becomes `revealed`; `instant` also reports the show of an element that never transitioned. */
  const end = (element: HTMLElement, animated: boolean, instant = false) => {
    settle(element)
    setState(element, 'revealed')
    if (!instant || notify(element, 'show', false)) notify(element, 'end', animated)
  }
  const showNow = (element: HTMLElement) => end(element, false, true)

  /** Becomes `pending`, instantly. */
  const conceal = (element: HTMLElement) => {
    entries.get(element)!.split()
    settle(element)
    setState(element, 'pending')
  }

  const finish = (element: HTMLElement) => {
    const entry = entries.get(element)!
    const last = entry.lastSegment()
    clearTimeout(entry.timer)
    entry.timer = setTimeout(
      () => {
        entry.timer = undefined
        if (stateOf(element) === 'revealing') end(element, true)
        else settle(element) // another call on the same element ended it
      },
      Math.max(transitionTime(element), last ? transitionTime(last) : 0) + 50
    )
  }

  /** Queue the transition of a pending element. */
  const play = (element: HTMLElement) => {
    inflight.add(element)
    enqueue({
      element,
      owner: inflight,
      setup: () => entries.get(element)!,
      alive: () => inflight.has(element),
      start: () => {
        if (stateOf(element) !== 'pending') return
        setState(element, 'revealing')
        notify(element, 'show', true)
      },
      finish: () => {
        if (!entries.has(element)) return
        const current = stateOf(element)
        if (current === 'revealing') finish(element)
        else if (current !== 'pending') settle(element)
      },
    })
  }

  /** Observe the element. `false` when the observer rejects an option. */
  const watch = (element: HTMLElement) => {
    const entry = entries.get(element)!
    // An observer callback already under way can outlive the entry.
    const live = () => entries.get(element) === entry
    entry.watcher?.()
    entry.watcher = null
    try {
      entry.watcher = observeVisibility(element, {
        root: opts.root ?? null,
        rootMargin: validMargin(entry.margin)
          ? entry.margin
          : (opts.rootMargin ?? DEFAULT_ROOT_MARGIN),
        threshold: entry.threshold,
        // A hidden element may need another entry, so it keeps being observed.
        once: !entry.repeat && !entry.held,
        inOut: entry.repeat,
        onChange: observed => {
          if (!live()) return
          if (!observed.isIntersecting) entry.held = false
          if (entry.seen) return
          entry.seen = true
          if (observed.isIntersecting) return
          const bottom = observed.rootBounds?.bottom ?? window.innerHeight
          const below = observed.boundingClientRect.top >= bottom
          // Content above the viewport is only hidden when it will be
          // revealed again on the way back (`repeat`).
          if (
            !isStatic(element) &&
            (below || entry.repeat) &&
            observed.boundingClientRect.height > 0
          )
            conceal(element)
          else showNow(element)
        },
        visible: () => {
          if (!live() || entry.held) return
          const current = stateOf(element)
          if (current === 'pending') play(element)
          else if (current === null) showNow(element) // in view on load
        },
        notVisible: () => {
          if (!live() || isStatic(element) || stateOf(element) === 'pending') return
          conceal(element)
          notify(element, 'hide', false)
        },
      })
    } catch {
      return false
    }
    return true
  }

  const showElement = (element: HTMLElement) => {
    const current = stateOf(element)
    if (current === null) {
      entries.get(element)!.seen = true // the first entry must not hide it
      showNow(element)
    } else if (current === 'pending' && !inflight.has(element)) play(element)
  }

  const hideElement = (element: HTMLElement) => {
    const entry = entries.get(element)!
    const hidden = stateOf(element) === 'pending' && !inflight.has(element)
    if (isStatic(element) || hidden) return
    conceal(element)
    entry.seen = entry.held = hiddenByHand = true
    // A `once` element stopped being observed after it was revealed.
    if (notify(element, 'hide', false)) watch(element)
  }

  const showAllNow = () =>
    [...entries.keys()].forEach(element => {
      if (entries.has(element) && stateOf(element) === 'pending' && isStatic(element))
        showNow(element)
    })

  const release = (element: HTMLElement) => {
    const entry = entries.get(element)!
    entry.watcher?.()
    settle(element)
    entries.delete(element)
    element.removeAttribute(STATE_ATTRIBUTE)
    try {
      entry.restore()
    } catch {
      // One element that cannot be restored must not stop the others.
    }
  }

  const stopMotion = onReducedMotionChange(isReduced => {
    if (isReduced) showAllNow()
  })

  const destroy = () => {
    if (!active) return
    active = false
    stopMotion()
    unwatchMedia.forEach(stop => stop())
    ;[...entries.keys()].forEach(release)
  }

  /** (Re)apply the options to `members`, keeping what each element already shows. */
  const build = (members: HTMLElement[]) => {
    const keep = new Set(members)
    ;[...entries.keys()].forEach(element => keep.has(element) || release(element))
    unwatchMedia.forEach(stop => stop())
    members.forEach(element => {
      const old = entries.get(element)
      const current = stateOf(element)
      // Pieces and delay of what is on screen stay as they are: no snapping.
      const shown = current === 'revealing' || current === 'revealed'
      const delay = element.style.getPropertyValue('--reveal-delay')
      old?.watcher?.()
      old?.restore(shown)
      const setup = prepare(element, opts, shown ? old?.memo : undefined)
      entries.set(element, {
        ...setup,
        watcher: null,
        timer: old?.timer,
        held: old?.held ?? false,
        seen: old?.seen ?? false,
      })
      if (current === 'pending') setup.split()
      if (delay && (current === 'revealing' || (starting && inflight.has(element))))
        element.style.setProperty('--reveal-delay', delay)
    })
    // Elements already shown are only watched again when they can hide.
    for (const [element, entry] of entries) {
      const current = stateOf(element)
      if (!entry.repeat && (current === 'revealing' || current === 'revealed')) continue
      if (!watch(element)) return false
    }

    // A query that stops matching shows what it governs right away. When it
    // starts matching again, revealed elements stay as they are.
    unwatchMedia = [...new Set([...entries.values()].map(entry => entry.media))].flatMap(query => {
      const mediaList = query ? list(query) : null
      if (!mediaList) return []
      const onChange = () => {
        if (!active || mediaList.matches) return
        ;[...entries].forEach(([element, entry]) => {
          if (entry.media !== query || !entries.has(element)) return
          const current = stateOf(element)
          if (current === 'pending') showNow(element)
          else if (current === 'revealing') end(element, false)
        })
      }
      mediaList.addEventListener('change', onChange)
      return [() => mediaList.removeEventListener('change', onChange)]
    })
    showAllNow()
    return true
  }

  /** Only the observer rejecting an option (such as `rootMargin`) undoes everything and leaves the content visible. */
  const apply = (members: HTMLElement[]) => {
    if (!build(members)) destroy()
  }

  const targets = (given?: ElementTarget) =>
    (given === undefined
      ? [...entries.keys()]
      : resolveElements(given).filter(element =>
          entries.has(element as HTMLElement)
        )) as HTMLElement[]

  const act = (fn: (element: HTMLElement) => void) => (given?: ElementTarget) => {
    targets(given).forEach(element => entries.has(element) && fn(element))
    return controller
  }

  const controller: RevealController = {
    get elements() {
      return [...entries.keys()]
    },
    show: act(showElement),
    hide: act(hideElement),
    update: next => {
      if (active) {
        opts = { ...opts, ...next }
        apply([...entries.keys()])
      }
      return controller
    },
    refresh: () => {
      // Controlled elements stay while connected, even when they no longer
      // match (a preset rewrote their attribute); new matches join.
      if (active)
        apply(
          [...new Set([...entries.keys(), ...resolve()])].filter(element => element.isConnected)
        )
      return controller
    },
    finished: () =>
      inflight.size > 0 ? new Promise<void>(done => waiters.push(done)) : Promise.resolve(),
    destroy,
  }

  if (active) apply(resolve())
  return controller
}

/**
 * Reveal every `[data-reveal]` element in `scope`, including elements added
 * later (AJAX content, framework swaps), and clean up elements that are
 * removed. Returns a controller that acts on all of them; `update()` also
 * applies to elements added later.
 */
export const autoReveal = ({
  selector = `[${ATTRIBUTE}]`,
  scope,
  observe = true,
  ...options
}: AutoRevealOptions = {}): RevealController => {
  let opts: RevealOptions = options
  let active = true
  const controllers = new Map<Element, RevealController>()
  const auto = autoInit({
    selector,
    observe,
    ...(scope && { root: scope }),
    init: element => {
      const single = reveal(element, opts)
      if (single.elements.length === 0) return single.destroy()
      controllers.set(element, single)
      return () => {
        controllers.delete(element)
        single.destroy()
      }
    },
  })

  const each = (target: ElementTarget | undefined, act: (single: RevealController) => void) =>
    (target === undefined
      ? [...controllers.values()]
      : resolveElements(target).map(element => controllers.get(element))
    ).forEach(single => single && act(single))

  const delegate = (name: 'show' | 'hide') => (target?: ElementTarget) => {
    each(target, single => single[name]())
    return controller
  }

  const controller: RevealController = {
    get elements() {
      return [...controllers.values()].flatMap(single => single.elements)
    },
    show: delegate('show'),
    hide: delegate('hide'),
    update: next => {
      opts = { ...opts, ...next }
      each(undefined, single => single.update(next))
      return controller
    },
    refresh: () => {
      if (active) {
        // The ones that exist (an element that comes back joins again), then the new ones.
        each(undefined, single => single.refresh())
        auto.refresh()
      }
      return controller
    },
    finished: () =>
      Promise.all([...controllers.values()].map(single => single.finished())).then(noop),
    destroy: () => {
      active = false
      auto.destroy()
    },
  }
  return controller
}
