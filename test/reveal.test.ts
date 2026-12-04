import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import revealDefault, {
  EVENT_PREFIX,
  REVEAL_EASINGS,
  REVEAL_EFFECTS,
  autoReveal,
  reveal,
  type RevealController,
} from '../src/index.js'
import * as vanilla from '../src/vanilla/index.js'
import {
  MockObserver,
  el,
  emit,
  installMock,
  installMotion,
  setReducedMotion,
  state,
  tick,
} from './helpers.js'

beforeEach(() => {
  installMock()
  installMotion(false)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('initial position', () => {
  it('never hides elements that start in view', async () => {
    const node = el()
    const onShow = vi.fn()
    reveal(node, { onShow })

    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealed')
    expect(onShow).toHaveBeenCalledWith(node)
  })

  it('hides elements below the fold and reveals them on entry', async () => {
    const node = el()
    const onShow = vi.fn()
    reveal(node, { onShow })

    emit(node, 'below')
    expect(state(node)).toBe('pending')
    expect(onShow).not.toHaveBeenCalled()

    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
    expect(onShow).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(60)
    expect(state(node)).toBe('revealed')
  })

  it('keeps content above the viewport visible unless it repeats', async () => {
    const once = el()
    const repeat = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    reveal([once, repeat])

    emit(once, 'above')
    emit(repeat, 'above')
    expect(state(once)).toBe('revealed')
    expect(state(repeat)).toBe('pending')
  })

  it('never hides elements without a box (display: none)', () => {
    const node = el()
    reveal(node)
    emit(node, 'hidden')
    expect(state(node)).toBe('revealed')
  })

  it('reads the first entry only once per element', () => {
    const node = el()
    reveal(node)
    emit(node, 'below')
    emit(node, 'above')
    expect(state(node)).toBe('pending')
  })
})

describe('repeat', () => {
  it('hides again on leaving and reveals on every entry', async () => {
    const node = el()
    const onHide = vi.fn()
    const onShow = vi.fn()
    reveal(node, { repeat: true, onHide, onShow })

    emit(node, 'below')
    emit(node, 'in')
    await tick()
    vi.advanceTimersByTime(60)
    expect(state(node)).toBe('revealed')

    emit(node, 'below')
    expect(state(node)).toBe('pending')
    expect(onHide).toHaveBeenCalledWith(node)

    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
    expect(onShow).toHaveBeenCalledTimes(2)
  })

  it('stops after the first reveal without repeat', async () => {
    const node = el()
    reveal(node)
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    emit(node, 'below')
    expect(state(node)).toBe('revealing')
  })
})

describe('settings', () => {
  it('sets the effect on empty values, keeps others and restores on cleanup', () => {
    const missing = document.body.appendChild(document.createElement('div'))
    const invalid = el({ 'data-reveal': 'spin' })
    const valid = el({ 'data-reveal': 'left' })
    const stop = reveal([missing, invalid, valid], { effect: 'zoom' })

    expect(missing.getAttribute('data-reveal')).toBe('zoom')
    expect(invalid.getAttribute('data-reveal')).toBe('spin')
    expect(valid.getAttribute('data-reveal')).toBe('left')

    stop.destroy()
    expect(missing.hasAttribute('data-reveal')).toBe(false)
    expect(invalid.getAttribute('data-reveal')).toBe('spin')
    expect(valid.getAttribute('data-reveal')).toBe('left')
  })

  it('defaults the effect to up', () => {
    const node = el()
    reveal(node)
    expect(node.getAttribute('data-reveal')).toBe('up')
  })

  it('maps attributes and options to custom properties, attributes first', () => {
    const node = el({
      'data-reveal': '',
      'data-reveal-duration': '900',
      'data-reveal-distance': '2rem',
    })
    node.style.setProperty('--reveal-delay', '40ms')
    const stop = reveal(node, { duration: 300, delay: 120 })

    expect(node.style.getPropertyValue('--reveal-duration')).toBe('900ms')
    expect(node.style.getPropertyValue('--reveal-delay')).toBe('120ms')
    expect(node.style.getPropertyValue('--reveal-distance')).toBe('2rem')

    stop.destroy()
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('')
    expect(node.style.getPropertyValue('--reveal-delay')).toBe('40ms')
    expect(node.style.getPropertyValue('--reveal-distance')).toBe('')
  })

  it('exposes the effect list', () => {
    expect(REVEAL_EFFECTS).toEqual([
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
    ])
    expect(REVEAL_EASINGS).toEqual(['smooth', 'snappy', 'spring', 'bounce'])
    expect(EVENT_PREFIX).toBe('reveal:')
    expect(revealDefault).toBe(reveal)
    expect(vanilla.default).toBe(reveal)
  })
})

describe('stagger', () => {
  it('cascades elements of the same container that enter together', async () => {
    const list = document.body.appendChild(document.createElement('ul'))
    list.setAttribute('data-reveal-stagger', '100')
    const items = [el(undefined, list), el(undefined, list), el(undefined, list)]
    items[2]!.setAttribute('data-reveal-delay', '50')
    reveal(items)

    items.forEach(item => emit(item, 'below'))
    // Entries arrive out of order; the cascade follows document order.
    ;[items[2]!, items[0]!, items[1]!].forEach(item => emit(item, 'in'))
    await tick()

    expect(items.map(item => item.style.getPropertyValue('--reveal-delay'))).toEqual([
      '',
      '100ms',
      '250ms',
    ])
    expect(items.every(item => state(item) === 'revealing')).toBe(true)
  })

  it('uses the option when there is no container and adds the CSS delay', async () => {
    const a = el()
    const b = el()
    b.style.setProperty('--reveal-delay', '0.2s')
    reveal([a, b], { stagger: 80 })

    emit(a, 'below')
    emit(b, 'below')
    emit(a, 'in')
    emit(b, 'in')
    await tick()
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('280ms')
  })

  it('does not cascade elements that enter in different frames', async () => {
    const a = el()
    const b = el()
    reveal([a, b], { stagger: 80 })
    emit(a, 'below')
    emit(b, 'below')

    emit(a, 'in')
    await tick()
    emit(b, 'in')
    await tick()
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('')
  })
})

describe('stagger with repeat', () => {
  it('drops an earlier cascade delay when the element is revealed alone', async () => {
    const a = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    const b = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    reveal([a, b], { stagger: 80 })
    emit(a, 'below')
    emit(b, 'below')
    emit(a, 'in')
    emit(b, 'in')
    await tick()
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('80ms')

    emit(b, 'below')
    emit(b, 'in')
    await tick()
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('')
  })
})

describe('reduced motion', () => {
  it('never hides anything when motion is reduced', () => {
    installMotion(true)
    const node = el()
    const onShow = vi.fn()
    reveal(node, { onShow, repeat: true })
    emit(node, 'below')
    expect(state(node)).toBe('revealed')
    expect(onShow).toHaveBeenCalledTimes(1)

    emit(node, 'in')
    emit(node, 'below')
    expect(state(node)).toBe('revealed')
  })

  it('shows hidden elements at once when the preference turns on', () => {
    const node = el()
    reveal(node, { repeat: true })
    emit(node, 'below')
    expect(state(node)).toBe('pending')

    setReducedMotion(true)
    expect(state(node)).toBe('revealed')

    emit(node, 'in')
    emit(node, 'below')
    expect(state(node)).toBe('revealed')
  })
})

describe('lifecycle', () => {
  it('leaves scrub elements to CSS', () => {
    const node = el({ 'data-reveal': '', 'data-reveal-scrub': '' })
    expect(reveal(node).elements).toEqual([])
    emit(node, 'below')
    expect(state(node)).toBeNull()
  })

  it('returns a no-op without elements or without a DOM', () => {
    expect(() => reveal('.missing').destroy()).not.toThrow()
    vi.stubGlobal('window', undefined)
    expect(() => reveal('[data-reveal]').destroy()).not.toThrow()
  })

  it('reveals [data-reveal] by default', () => {
    const node = el()
    reveal()
    emit(node, 'below')
    expect(state(node)).toBe('pending')
  })

  it('cleans up state, timers and observers', async () => {
    const node = el()
    const onShow = vi.fn()
    const stop = reveal(node, { onShow })
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    stop.destroy()
    stop.destroy()

    expect(state(node)).toBeNull()
    vi.advanceTimersByTime(100)
    expect(state(node)).toBeNull()
    emit(node, 'below')
    expect(state(node)).toBeNull()
  })

  it('does not reveal after cleanup when the cascade was already queued', async () => {
    const node = el()
    const stop = reveal(node)
    emit(node, 'below')
    emit(node, 'in')
    stop.destroy()
    await tick()
    expect(state(node)).toBeNull()
  })
})

describe('autoReveal', () => {
  it('reveals matching elements, including ones added and removed later', async () => {
    // MutationObserver records are delivered as microtasks; real timers let them run.
    vi.useRealTimers()
    const settle = () => new Promise(resolve => setTimeout(resolve, 0))
    const first = el()
    const controller = autoReveal({ selector: '[data-reveal]', stagger: 0 })
    emit(first, 'below')
    expect(state(first)).toBe('pending')

    const later = el()
    await settle()
    emit(later, 'below')
    expect(state(later)).toBe('pending')

    later.remove()
    await settle()
    expect(state(later)).toBeNull()

    controller.destroy()
    expect(state(first)).toBeNull()
  })

  it('can be limited to a scope', () => {
    const section = document.body.appendChild(document.createElement('section'))
    const inside = el(undefined, section)
    const outside = el()
    const controller = autoReveal({ scope: section, observe: false })
    emit(inside, 'below')
    emit(outside, 'below')
    expect(state(inside)).toBe('pending')
    expect(state(outside)).toBeNull()
    controller.destroy()
  })
})

describe('effect composition', () => {
  it('keeps any list of effects, known or from your own CSS', () => {
    const composed = el({ 'data-reveal': 'up blur' })
    const wipe = el({ 'data-reveal': '  wipe-left   fade ' })
    const unknown = el({ 'data-reveal': 'up spin' })
    const stop = reveal([composed, wipe, unknown], { effect: 'zoom fade' })

    expect(composed.getAttribute('data-reveal')).toBe('up blur')
    expect(wipe.getAttribute('data-reveal')).toBe('  wipe-left   fade ')
    expect(unknown.getAttribute('data-reveal')).toBe('up spin')
    stop.destroy()
    expect(unknown.getAttribute('data-reveal')).toBe('up spin')
  })
})

describe('easing', () => {
  it('applies presets as an attribute and custom easings as a variable, with undo', () => {
    const preset = el()
    const custom = el()
    const attribute = el({ 'data-reveal': '', 'data-reveal-easing': 'ease-in-out' })
    const own = el({ 'data-reveal': '', 'data-reveal-easing': 'snappy' })
    const stopPreset = reveal(preset, { easing: 'spring' })
    const stopCustom = reveal(custom, { easing: 'cubic-bezier(0.1, 0.2, 0.3, 0.4)' })
    const stopOthers = reveal([attribute, own], { easing: 'bounce' })

    expect(preset.getAttribute('data-reveal-easing')).toBe('spring')
    expect(preset.style.getPropertyValue('--reveal-easing')).toBe('')
    expect(custom.style.getPropertyValue('--reveal-easing')).toBe(
      'cubic-bezier(0.1, 0.2, 0.3, 0.4)'
    )
    expect(attribute.style.getPropertyValue('--reveal-easing')).toBe('ease-in-out')
    expect(own.getAttribute('data-reveal-easing')).toBe('snappy')

    stopPreset.destroy()
    stopCustom.destroy()
    stopOthers.destroy()
    expect(preset.hasAttribute('data-reveal-easing')).toBe(false)
    expect(custom.style.getPropertyValue('--reveal-easing')).toBe('')
    expect(attribute.style.getPropertyValue('--reveal-easing')).toBe('')
    expect(own.getAttribute('data-reveal-easing')).toBe('snappy')
  })
})

describe('threshold and margin per element', () => {
  it('observes elements with different settings separately', () => {
    const plain = el()
    const half = el({ 'data-reveal': '', 'data-reveal-threshold': '0.5' })
    const margin = el({
      'data-reveal': '',
      'data-reveal-margin': '10px',
      'data-reveal-threshold': '3',
    })
    reveal([plain, half, margin], { rootMargin: '5px' })

    const options = MockObserver.instances.map(o => [
      o.options.rootMargin,
      [o.options.threshold].flat()[0],
    ])
    expect(options).toContainEqual(['5px', 0])
    expect(options).toContainEqual(['5px', 0.5])
    expect(options).toContainEqual(['10px', 1])
    expect(MockObserver.instances.filter(o => o.observed.size > 0)).toHaveLength(3)
  })
})

describe('media condition', () => {
  const queries = new Map<string, { matches: boolean; listeners: Set<() => void> }>()
  const stubMedia = () =>
    vi.stubGlobal('matchMedia', (query: string) => {
      const entry = queries.get(query) ?? { matches: false, listeners: new Set<() => void>() }
      queries.set(query, entry)
      return {
        get matches() {
          return entry.matches
        },
        media: query,
        addEventListener: (_: string, fn: () => void) => entry.listeners.add(fn),
        removeEventListener: (_: string, fn: () => void) => entry.listeners.delete(fn),
      }
    })
  const setMedia = (query: string, matches: boolean) => {
    const entry = queries.get(query)!
    entry.matches = matches
    entry.listeners.forEach(fn => fn())
  }

  beforeEach(() => {
    queries.clear()
    stubMedia()
  })

  it('shows elements as is while the query does not match', () => {
    const node = el({ 'data-reveal': '', 'data-reveal-media': '(min-width: 40rem)' })
    const onShow = vi.fn()
    reveal(node, { onShow })
    emit(node, 'below')
    expect(state(node)).toBe('revealed')
    expect(onShow).toHaveBeenCalledTimes(1)
  })

  it('hides while the query matches and shows pending elements when it stops matching', async () => {
    const query = '(min-width: 40rem)'
    queries.set(query, { matches: true, listeners: new Set() })
    const pendingNode = el({ 'data-reveal': '' })
    const movingNode = el({ 'data-reveal': '' })
    const events: string[] = []
    pendingNode.addEventListener('reveal:end', () => events.push('pending'))
    movingNode.addEventListener('reveal:end', () => events.push('moving'))
    const stop = reveal([pendingNode, movingNode], { media: query })

    emit(pendingNode, 'below')
    emit(movingNode, 'below')
    emit(movingNode, 'in')
    await tick()
    expect(state(pendingNode)).toBe('pending')
    expect(state(movingNode)).toBe('revealing')

    setMedia(query, false)
    expect(state(pendingNode)).toBe('revealed')
    expect(state(movingNode)).toBe('revealed')
    expect(events.sort()).toEqual(['moving', 'pending'])

    // Matching again leaves revealed elements alone.
    setMedia(query, true)
    expect(state(pendingNode)).toBe('revealed')

    stop.destroy()
    expect(queries.get(query)!.listeners.size).toBe(0)
  })

  it('repeat: matching, then not, then matching again keeps what was shown and hides on exit', async () => {
    const query = '(min-width: 40rem)'
    queries.set(query, { matches: true, listeners: new Set() })
    const node = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    const ends: boolean[] = []
    node.addEventListener('reveal:end', event => ends.push((event as CustomEvent).detail.animated))
    reveal(node, { media: query })
    emit(node, 'below')
    expect(state(node)).toBe('pending')

    setMedia(query, false)
    expect(state(node)).toBe('revealed')
    expect(ends).toEqual([false])
    emit(node, 'in')
    emit(node, 'below')
    expect(state(node)).toBe('revealed')

    setMedia(query, true)
    expect(state(node)).toBe('revealed')
    emit(node, 'in')
    emit(node, 'below')
    expect(state(node)).toBe('pending')
  })

  it('reports a snap during the transition as not animated', async () => {
    const query = '(min-width: 40rem)'
    queries.set(query, { matches: true, listeners: new Set() })
    const node = el()
    const ends: boolean[] = []
    node.addEventListener('reveal:end', event => ends.push((event as CustomEvent).detail.animated))
    reveal(node, { media: query })
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    setMedia(query, false)
    expect(ends).toEqual([false])
  })

  it('ignores a change that keeps matching and works without matchMedia', () => {
    const query = '(min-width: 40rem)'
    queries.set(query, { matches: true, listeners: new Set() })
    const node = el({ 'data-reveal': '', 'data-reveal-media': query })
    reveal(node)
    emit(node, 'below')
    setMedia(query, true)
    expect(state(node)).toBe('pending')

    vi.stubGlobal('matchMedia', undefined)
    const other = el({ 'data-reveal': '', 'data-reveal-media': '(min-width: 1px)' })
    reveal(other)
    emit(other, 'below')
    expect(state(other)).toBe('pending')
  })
})

describe('reduced motion: fade', () => {
  it('keeps hiding and revealing when the mode is fade', async () => {
    installMotion(true)
    const faded = el({ 'data-reveal': '' })
    const shown = el({ 'data-reveal': '' })
    const attribute = el({ 'data-reveal': '', 'data-reveal-reduced': 'show' })
    const stop = reveal(faded, { reducedMotion: 'fade' })
    reveal([shown, attribute])
    reveal(attribute, { reducedMotion: 'fade' })

    expect(faded.getAttribute('data-reveal-reduced')).toBe('fade')
    expect(attribute.getAttribute('data-reveal-reduced')).toBe('show')
    emit(faded, 'below')
    emit(shown, 'below')
    emit(attribute, 'below')
    expect(state(faded)).toBe('pending')
    expect(state(shown)).toBe('revealed')
    expect(state(attribute)).toBe('revealed')

    emit(faded, 'in')
    await tick()
    expect(state(faded)).toBe('revealing')
    vi.advanceTimersByTime(60)
    expect(state(faded)).toBe('revealed')

    stop.destroy()
    expect(faded.hasAttribute('data-reveal-reduced')).toBe(false)
  })

  it('leaves fade elements pending when the preference turns on, and hides them again', () => {
    const faded = el({ 'data-reveal': '', 'data-reveal-reduced': 'fade', 'data-reveal-repeat': '' })
    const plain = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    reveal([faded, plain])
    emit(faded, 'below')
    emit(plain, 'below')

    setReducedMotion(true)
    expect(state(faded)).toBe('pending')
    expect(state(plain)).toBe('revealed')
  })
})

describe('lifecycle events', () => {
  const listeners: Array<() => void> = []
  afterEach(() => listeners.splice(0).forEach(remove => remove()))

  const record = (node: Element, onEnd?: (element: Element) => void) => {
    const log: Array<[string, boolean]> = []
    ;['show', 'end', 'hide'].forEach(name => {
      const listener = (event: Event) =>
        log.push([name, (event as CustomEvent<{ animated: boolean }>).detail.animated])
      document.addEventListener(`reveal:${name}`, listener)
      listeners.push(() => document.removeEventListener(`reveal:${name}`, listener))
    })
    return { log, node, onEnd }
  }

  it('dispatches show, end and hide in order with detail.animated', async () => {
    const node = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    const calls: string[] = []
    const { log } = record(node)
    reveal(node, {
      onShow: () => calls.push('onShow'),
      onEnd: () => calls.push('onEnd'),
      onHide: () => calls.push('onHide'),
    })

    emit(node, 'below')
    emit(node, 'in')
    await tick()
    expect(log).toEqual([['show', true]])
    vi.advanceTimersByTime(60)
    emit(node, 'below')
    expect(log).toEqual([
      ['show', true],
      ['end', true],
      ['hide', false],
    ])
    expect(calls).toEqual(['onShow', 'onEnd', 'onHide'])
  })

  it('reports instant reveals as not animated', () => {
    const node = el()
    const { log } = record(node)
    const onEnd = vi.fn()
    reveal(node, { onEnd })
    emit(node, 'in')
    expect(log).toEqual([
      ['show', false],
      ['end', false],
    ])
    expect(onEnd).toHaveBeenCalledWith(node)
  })

  it('reveals hidden elements with callbacks and events when reduced motion turns on', () => {
    const node = el()
    const { log } = record(node)
    const onShow = vi.fn()
    const onEnd = vi.fn()
    reveal(node, { onShow, onEnd })
    emit(node, 'below')
    expect(onShow).not.toHaveBeenCalled()

    setReducedMotion(true)
    expect(onShow).toHaveBeenCalledWith(node)
    expect(onEnd).toHaveBeenCalledWith(node)
    expect(log).toEqual([
      ['show', false],
      ['end', false],
    ])
  })

  it('fires nothing after cleanup', async () => {
    const node = el()
    const { log } = record(node)
    const onEnd = vi.fn()
    const stop = reveal(node, { onEnd })
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    log.length = 0
    stop.destroy()
    vi.advanceTimersByTime(100)
    expect(log).toEqual([])
    expect(onEnd).not.toHaveBeenCalled()
  })
})

describe('robustness', () => {
  it('falls back to the option when data-reveal-margin is rejected by the observer', () => {
    class Strict extends MockObserver {
      constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
        if (!/^(-?\d+(px|%)\s*)+$/.test(options.rootMargin ?? '')) throw new SyntaxError('bad')
        super(callback, options)
      }
    }
    vi.stubGlobal('IntersectionObserver', Strict)
    const bad = el({ 'data-reveal': '', 'data-reveal-margin': 'foo' })
    const worse = el({ 'data-reveal': '', 'data-reveal-margin': '10' })
    const good = el({ 'data-reveal': '', 'data-reveal-margin': '8px' })
    expect(() => reveal([bad, worse, good], { rootMargin: '4px' })).not.toThrow()

    const margins = MockObserver.instances
      .filter(o => o.observed.size > 0)
      .map(o => o.options.rootMargin)
    expect(margins.sort()).toEqual(['4px', '8px'])
    emit(bad, 'below')
    expect(state(bad)).toBe('pending')
  })

  it('undoes everything and returns a no-op when the option margin is rejected', () => {
    class Strict extends MockObserver {
      constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
        if (options.rootMargin === 'foo') throw new SyntaxError('bad')
        super(callback, options)
      }
    }
    vi.stubGlobal('IntersectionObserver', Strict)
    const node = el({ 'data-reveal': '', 'data-reveal-duration': '300' })
    let stop: RevealController = reveal(document.createElement('i'))
    expect(() => (stop = reveal(node, { rootMargin: 'foo', effect: 'zoom' }))).not.toThrow()
    expect(node.getAttribute('data-reveal')).toBe('')
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('')
    expect(node.hasAttribute('data-reveal-state')).toBe(false)
    expect(() => stop.destroy()).not.toThrow()
  })

  it('does not touch an element whose call was destroyed before the cascade ran', async () => {
    const node = el({ 'data-reveal': '', 'data-reveal-stagger': '50' })
    const other = el({ 'data-reveal': '' })
    const stop = reveal([node, other], { stagger: 50 })
    emit(node, 'below')
    emit(other, 'below')
    emit(node, 'in')
    emit(other, 'in')
    stop.destroy()
    other.style.setProperty('--reveal-delay', '7ms')
    await tick()
    expect(other.style.getPropertyValue('--reveal-delay')).toBe('7ms')
    expect(state(node)).toBeNull()
  })

  it('shows a revealing element, not animated, when reduced motion turns on mid-transition', async () => {
    const node = el()
    const ends: boolean[] = []
    node.addEventListener('reveal:end', event => ends.push((event as CustomEvent).detail.animated))
    reveal(node)
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')

    setReducedMotion(true)
    vi.advanceTimersByTime(100)
    // The CSS safety net removes the transition; the timer still finishes it.
    expect(state(node)).toBe('revealed')
    expect(ends).toEqual([true])
  })
})
