// DOM-free part of reveal: types, constants and pure helpers. The DOM
// controller lives in src/vanilla/reveal.ts.
import { type AutoInitController, type ElementTarget } from '@samline/internal'

export type { AutoInitController, ElementTarget }

/**
 * Effects shipped in `style.css`. An empty `data-reveal` means `'up'`. Several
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

/** `pending` (hidden), `revealing` (transition running) or `revealed`. */
export type RevealState = 'pending' | 'revealing' | 'revealed'

export interface RevealOptions {
  /**
   * Effect, or space-separated effects (`'up blur'`), for elements whose
   * `data-reveal` is empty, missing or invalid. Defaults to `'up'`.
   */
  effect?: RevealEffect | `${RevealEffect} ${string}`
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
  onReveal?: (element: Element) => void
  /** Called when an element becomes `revealed`: its transition ended, or it was shown without one. */
  onRevealed?: (element: Element) => void
  /** Called when a `repeat` element is hidden again after leaving the viewport. */
  onHide?: (element: Element) => void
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
export const EASING_ATTRIBUTE = 'data-reveal-easing'
export const THRESHOLD_ATTRIBUTE = 'data-reveal-threshold'
export const MARGIN_ATTRIBUTE = 'data-reveal-margin'
export const MEDIA_ATTRIBUTE = 'data-reveal-media'
export const REDUCED_ATTRIBUTE = 'data-reveal-reduced'
export const DEFAULT_ROOT_MARGIN = '0px 0px 64px 0px'
/** Events are dispatched on the element as `reveal:show`, `reveal:end` and `reveal:hide`. */
export const EVENT_PREFIX = 'reveal:'

export const isEffect = (value: string | null): value is RevealEffect =>
  (REVEAL_EFFECTS as readonly string[]).includes(value ?? '')

/** Non-empty and every space-separated token is a known effect. */
export const isEffectList = (value: string | null): boolean => {
  const tokens = (value ?? '').split(/\s+/).filter(Boolean)
  return tokens.length > 0 && tokens.every(token => isEffect(token))
}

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
