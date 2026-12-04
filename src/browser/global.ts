import { autoReveal, reveal, REVEAL_EASINGS, REVEAL_EFFECTS } from '../vanilla/index.js'
import type { ElementTarget, RevealController } from '../vanilla/index.js'

/**
 * Classic script for pages without a build step. It reveals every
 * `[data-reveal]` element as soon as the DOM is ready, including elements
 * added later. Add `data-manual` to the script tag to start it yourself with
 * `Reveal.auto()`; calling `Reveal.auto()` before the DOM is ready also
 * replaces the automatic start.
 */
const script = typeof document !== 'undefined' ? document.currentScript : null
const manual = script?.hasAttribute('data-manual') ?? false

let controller: RevealController | null = null

const api = {
  reveal,
  autoReveal,
  effects: REVEAL_EFFECTS,
  easings: REVEAL_EASINGS,
  /** Start (or restart) automatic revealing. Returns the controller. */
  auto: (options?: Parameters<typeof autoReveal>[0]) => {
    controller?.destroy()
    controller = autoReveal(options)
    return controller
  },
  /** `refresh()` of the automatic run. Safe before it exists; returns its controller or `null`. */
  refresh: () => controller?.refresh() ?? null,
  /** `show(target?)` of the automatic run. Safe before it exists. */
  show: (target?: ElementTarget) => controller?.show(target) ?? null,
  /** `hide(target?)` of the automatic run. Safe before it exists. */
  hide: (target?: ElementTarget) => controller?.hide(target) ?? null,
  /** The controller of the automatic run, or `null`. */
  get controller() {
    return controller
  },
}

export type RevealGlobal = typeof api

const scope = globalThis as typeof globalThis & { Reveal?: RevealGlobal }
scope.Reveal = api

if (!manual && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    // A page script may already have started it with its own options.
    document.addEventListener('DOMContentLoaded', () => controller ?? api.auto(), { once: true })
  } else {
    api.auto()
  }
}

export { autoReveal, reveal }
