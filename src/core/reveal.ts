// DOM-free part of reveal: types, constants and pure helpers. The DOM
// controller lives in src/vanilla/reveal.ts.
import { type ElementTarget } from '@samline/internal'

export type { ElementTarget }

/**
 * Effects shipped in `style.css`. An empty `data-reveal` means `'up'`; other values are effects of your own CSS. Several
 * can be combined with spaces (`'up blur'`): one direction and one wipe at most.
 */
export const REVEAL_EFFECTS = [
  'up',
  'down',
  'left',
  'right',
  'fade',
  'zoom',
  'blur',
  'rotate',
  'wipe-up',
  'wipe-down',
  'wipe-left',
  'wipe-right',
] as const

export type RevealEffect = (typeof REVEAL_EFFECTS)[number]

/** Easing presets shipped in `style.css`. */
export const REVEAL_EASINGS = ['smooth', 'snappy', 'spring', 'bounce'] as const

export type RevealEasing = (typeof REVEAL_EASINGS)[number]

/** Where a cascade starts: `start` is document order, `random` shuffles. */
export const REVEAL_STAGGER_FROM = ['start', 'end', 'center', 'edges', 'random'] as const

export type RevealStaggerFrom = (typeof REVEAL_STAGGER_FROM)[number]

/** How cascade gaps are spaced: `linear` is even, `out` shrinks them as the cascade goes on. */
export const REVEAL_STAGGER_EASE = ['linear', 'out'] as const

export type RevealStaggerEase = (typeof REVEAL_STAGGER_EASE)[number]

/** Split text into `words` or `chars` (graphemes) that animate one after another. */
export const REVEAL_SPLIT = ['words', 'chars'] as const

export type RevealSplit = (typeof REVEAL_SPLIT)[number]

/** `pending` (hidden), `revealing` (transition running) or `revealed`. */
export type RevealState = 'pending' | 'revealing' | 'revealed'

export interface RevealOptions {
  /**
   * Effect, space-separated effects (`'up blur'`) or the name of an effect of
   * your own CSS, for elements whose `data-reveal` is empty or missing.
   * Defaults to `'up'`.
   */
  effect?: RevealEffect | (string & {})
  /** Transition length in milliseconds. Defaults to the CSS value (600). */
  duration?: number
  /** Delay before the transition in milliseconds. Defaults to the CSS value (0). */
  delay?: number
  /** CSS length for `up`, `down`, `left` and `right`. Defaults to the CSS value (`0.75rem`). */
  distance?: string
  /**
   * Milliseconds added per element when several elements are revealed
   * together, in document order, so they appear in cascade. Defaults to `0`.
   */
  stagger?: number
  /**
   * Where the cascade starts: `'start'`, `'end'`, `'center'`, `'edges'` or
   * `'random'`. `data-reveal-stagger-from` on the container wins. Defaults to `'start'`.
   */
  staggerFrom?: RevealStaggerFrom
  /**
   * Cascade over rows and columns instead of a line, measured from the layout.
   * `data-reveal-stagger-grid` on the container wins. Defaults to `false`.
   */
  staggerGrid?: boolean
  /**
   * Spacing of the gaps: `'linear'` or `'out'` (shrinking).
   * `data-reveal-stagger-ease` on the container wins. Defaults to `'linear'`.
   */
  staggerEase?: RevealStaggerEase
  /**
   * Longest cascade in milliseconds; longer ones are scaled down to fit.
   * `data-reveal-stagger-max` on the container wins. Defaults to no limit.
   */
  staggerMax?: number
  /**
   * Animate the text word by word or character by character instead of the
   * element as a whole. `data-reveal-split` wins. Elements with links, buttons
   * or other interactive content are revealed as a whole.
   */
  split?: RevealSplit
  /** Hide again after leaving the viewport, and reveal on every entry. Defaults to `false`. */
  repeat?: boolean
  /** Scroll container. Defaults to the viewport. */
  root?: Element | Document | null
  /** Grow or shrink the root box. Defaults to `'0px 0px 64px 0px'`: starts just before entering. */
  rootMargin?: string
  /** Share of the element that must be visible, `0` to `1`. Defaults to `0`. */
  threshold?: number
  /**
   * A preset (`'smooth'`, `'snappy'`, `'spring'`, `'bounce'`) or any CSS
   * timing function. `data-reveal-easing` wins. Defaults to the CSS value (`smooth`).
   */
  easing?: string
  /**
   * Media query. While it does not match, elements are shown as is and never
   * hidden. `data-reveal-media` wins.
   */
  media?: string
  /**
   * What reduced motion does: `'show'` shows everything at once, `'fade'` still
   * hides and reveals but only fades. `data-reveal-reduced` wins. Defaults to `'show'`.
   */
  reducedMotion?: 'show' | 'fade'
  /**
   * Called when an element is shown: when its transition starts, or right
   * away for elements that were already in view and never hidden.
   */
  onShow?: (element: Element) => void
  /** Called when an element becomes `revealed`: its transition ended, or it was shown without one. */
  onEnd?: (element: Element) => void
  /** Called when an element is hidden again: it left the viewport (`repeat`) or `hide()` was called. */
  onHide?: (element: Element) => void
  /**
   * Named sets of per-element options. An element whose `data-reveal` is a
   * key uses them: its own attributes win, then the preset, then the options
   * of the call. A preset holds no `root`, callbacks or presets.
   */
  presets?: Record<string, RevealPreset>
}

/** Options a preset can hold: the per-element ones. */
export type RevealPreset = Omit<RevealOptions, 'root' | 'onShow' | 'onEnd' | 'onHide' | 'presets'>

/** What `reveal()` and `autoReveal()` return. Inert without a DOM or matching elements. */
export interface RevealController {
  /** The elements currently controlled. */
  readonly elements: Element[]
  /**
   * Reveal now, with the transition and the cascade, even off screen. Without
   * `target`, every controlled element; otherwise the controlled ones among them.
   */
  show: (target?: ElementTarget) => RevealController
  /** Hide again instantly and call `onHide`. Static elements stay visible. */
  hide: (target?: ElementTarget) => RevealController
  /** Merge `options` into the current ones and apply them again. */
  update: (options: RevealOptions) => RevealController
  /** Resolve the target again: new matches join, disconnected elements leave. */
  refresh: () => RevealController
  /** Resolves when no controlled element is queued or revealing. Never rejects. */
  finished: () => Promise<void>
  /** Stop observing and restore the markup. Idempotent. */
  destroy: () => void
}

/** `detail` of the `reveal:show`, `reveal:end` and `reveal:hide` events. */
export interface RevealEventDetail {
  /** `false` when the element was shown or hidden without a transition. */
  animated: boolean
}

export interface AutoRevealOptions extends RevealOptions {
  /** Elements to reveal. Defaults to `'[data-reveal]'`. */
  selector?: string
  /** Where to look for them. Defaults to `document`. */
  scope?: ParentNode
  /** Also reveal matching elements added later. Defaults to `true`. */
  observe?: boolean
}

export const ATTRIBUTE = 'data-reveal'
export const STATE_ATTRIBUTE = 'data-reveal-state'
export const SCRUB_ATTRIBUTE = 'data-reveal-scrub'
export const STAGGER_ATTRIBUTE = 'data-reveal-stagger'
export const STAGGER_FROM_ATTRIBUTE = 'data-reveal-stagger-from'
export const STAGGER_GRID_ATTRIBUTE = 'data-reveal-stagger-grid'
export const STAGGER_EASE_ATTRIBUTE = 'data-reveal-stagger-ease'
export const STAGGER_MAX_ATTRIBUTE = 'data-reveal-stagger-max'
export const SPLIT_ATTRIBUTE = 'data-reveal-split'
export const SPLIT_STAGGER_ATTRIBUTE = 'data-reveal-split-stagger'
export const SPLIT_MAX_ATTRIBUTE = 'data-reveal-split-max'
export const EASING_ATTRIBUTE = 'data-reveal-easing'
export const THRESHOLD_ATTRIBUTE = 'data-reveal-threshold'
export const MARGIN_ATTRIBUTE = 'data-reveal-margin'
export const MEDIA_ATTRIBUTE = 'data-reveal-media'
export const REDUCED_ATTRIBUTE = 'data-reveal-reduced'
export const DEFAULT_ROOT_MARGIN = '0px 0px 64px 0px'
/** Events are dispatched on the element as `reveal:show`, `reveal:end` and `reveal:hide`. */
export const EVENT_PREFIX = 'reveal:'

export const isEasingPreset = (value: string): value is RevealEasing =>
  (REVEAL_EASINGS as readonly string[]).includes(value)

/** `"0.6s, 200ms"` → `[600, 200]`. */
export const toMilliseconds = (list: string): number[] =>
  list.split(',').map(part => {
    const value = parseFloat(part)
    if (!Number.isFinite(value)) return 0
    return part.trim().endsWith('ms') ? value : value * 1000
  })

export const ms = (value: number) => `${Math.max(0, value)}ms`

/** Row and column index of an item in a grid. */
export interface StaggerCell {
  row: number
  col: number
}

export interface StaggerOptions {
  /** Milliseconds per position step. */
  stagger: number
  from?: RevealStaggerFrom
  ease?: RevealStaggerEase
  /** Longest total cascade; longer ones are scaled down. Ignored unless above `0`. */
  max?: number
  /** Row and column of each item, in order. Without them, items form one line. */
  cells?: readonly StaggerCell[]
}

/**
 * `[0, 1, 1.5, 40, 41]` → `[0, 0, 0, 1, 1]`: values within `tolerance` of the
 * first value of their cluster share an index.
 */
export const clusterIndexes = (values: readonly number[], tolerance = 2): number[] => {
  const starts: number[] = []
  ;[...values]
    .sort((a, b) => a - b)
    .forEach(value => {
      if (starts.length === 0 || value - starts[starts.length - 1]! > tolerance) starts.push(value)
    })
  return values.map(value => starts.filter(start => start <= value).length - 1)
}

/**
 * Delay in milliseconds of each of `count` items revealed together, in
 * document order. Without `cells` the items form one line. The first in time
 * gets `0`. The cascade is `stagger` times the largest position long, and
 * `ease` only changes how it is spaced.
 */
export const staggerDelays = (count: number, options: StaggerOptions): number[] => {
  const { stagger, from = 'start', ease = 'linear', max = 0 } = options
  const cells = options.cells ?? Array.from({ length: count }, (_, col) => ({ row: 0, col }))
  const maxRow = Math.max(...cells.map(cell => cell.row))
  const maxCol = Math.max(...cells.map(cell => cell.col))
  // Distance from the center cell; a line is a grid of one row.
  const away = cells.map(cell => Math.hypot(cell.row - maxRow / 2, cell.col - maxCol / 2))
  const reach = Math.max(...away)
  let spots = cells.map((cell, i) =>
    from === 'end'
      ? maxRow - cell.row + (maxCol - cell.col)
      : from === 'center'
        ? away[i]!
        : from === 'edges'
          ? reach - away[i]!
          : cell.row + cell.col
  )
  if (from === 'random') {
    spots = spots.map((_, i) => i)
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[spots[i], spots[j]] = [spots[j]!, spots[i]!]
    }
  }
  const low = Math.min(...spots)
  spots = spots.map(spot => spot - low)
  const top = Math.max(...spots)
  const total = top * stagger
  const scale = max > 0 && total > max ? max / total : 1
  return spots.map(
    spot => (ease === 'out' ? total * (1 - (1 - spot / top) ** 2) : spot * stagger) * scale
  )
}
