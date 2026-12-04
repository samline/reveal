import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { autoReveal, reveal } from '../src/index.js'
import { el, emit, installMock, installMotion, setReducedMotion, state, tick } from './helpers.js'

beforeEach(() => {
  installMock()
  installMotion(false)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Hidden below the fold, then revealed and finished. */
const revealed = async (node: Element) => {
  emit(node, 'below')
  emit(node, 'in')
  await tick()
  vi.advanceTimersByTime(700)
}

describe('inert controller', () => {
  const check = async (controller: ReturnType<typeof reveal>) => {
    const { show, hide, update, refresh, finished, destroy } = controller
    expect(controller.elements).toEqual([])
    expect(show()).toBe(controller)
    expect(hide('.x')).toBe(controller)
    expect(update({ stagger: 5 })).toBe(controller)
    expect(refresh()).toBe(controller)
    await expect(finished()).resolves.toBeUndefined()
    expect(() => {
      show()
      hide()
      update({})
      refresh()
      destroy()
      destroy()
    }).not.toThrow()
  }

  it('is safe without a DOM', async () => {
    vi.stubGlobal('window', undefined)
    await check(reveal('[data-reveal]'))
    await check(autoReveal().update({}))
  })

  it('is safe without matching elements and for scrub elements', async () => {
    await check(reveal('.missing'))
    const scrub = el({ 'data-reveal': '', 'data-reveal-scrub': '' })
    await check(reveal(scrub))
  })

  it('is inert when the observer rejects an option', async () => {
    const node = el()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor() {
          throw new SyntaxError('bad')
        }
      }
    )
    await check(reveal(node, { rootMargin: 'foo' }))
  })

  it('does everything but nothing after destroy', async () => {
    const node = el()
    const controller = reveal(node)
    emit(node, 'below')
    controller.destroy()
    controller.destroy()
    expect(controller.elements).toEqual([])
    expect(controller.show(node)).toBe(controller)
    expect(controller.hide(node)).toBe(controller)
    expect(controller.update({ duration: 5 })).toBe(controller)
    expect(controller.refresh()).toBe(controller)
    await tick()
    expect(state(node)).toBeNull()
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('')
    await expect(controller.finished()).resolves.toBeUndefined()
  })
})

describe('show', () => {
  it('reveals pending elements off screen with the transition and the cascade', async () => {
    const a = el()
    const b = el()
    const onShow = vi.fn()
    const controller = reveal([a, b], { stagger: 80, onShow })
    emit(a, 'below')
    emit(b, 'below')
    expect(controller.show()).toBe(controller)
    expect(state(a)).toBe('pending')
    await tick()
    expect(state(a)).toBe('revealing')
    expect(state(b)).toBe('revealing')
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('80ms')
    expect(onShow).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(700)
    expect(state(a)).toBe('revealed')
  })

  it('limits a target to controlled elements and leaves revealing ones alone', async () => {
    const a = el()
    const b = el()
    const outsider = el()
    const onShow = vi.fn()
    const controller = reveal([a, b], { onShow })
    emit(a, 'below')
    emit(b, 'below')
    controller.show([a, outsider])
    await tick()
    expect(state(a)).toBe('revealing')
    expect(state(b)).toBe('pending')
    expect(state(outsider)).toBeNull()
    controller.show(a)
    await tick()
    expect(onShow).toHaveBeenCalledTimes(1)
  })

  it('shows an element that was not observed yet, and the observer does not hide it', () => {
    const node = el()
    const onShow = vi.fn()
    const onEnd = vi.fn()
    const controller = reveal(node, { onShow, onEnd })
    controller.show()
    expect(state(node)).toBe('revealed')
    expect(onShow).toHaveBeenCalledWith(node)
    expect(onEnd).toHaveBeenCalledWith(node)
    emit(node, 'below')
    expect(state(node)).toBe('revealed')
  })
})

describe('hide', () => {
  it('hides a revealed element instantly and calls onHide', async () => {
    const node = el()
    const onHide = vi.fn()
    const events = vi.fn()
    document.addEventListener('reveal:hide', events)
    const controller = reveal(node, { onHide })
    await revealed(node)
    expect(state(node)).toBe('revealed')

    expect(controller.hide()).toBe(controller)
    expect(state(node)).toBe('pending')
    expect(onHide).toHaveBeenCalledWith(node)
    expect(events).toHaveBeenCalledTimes(1)
    controller.hide()
    expect(onHide).toHaveBeenCalledTimes(1)
    document.removeEventListener('reveal:hide', events)
  })

  it('observes a non-repeat element again, so scrolling back reveals it', async () => {
    const node = el()
    const controller = reveal(node)
    await revealed(node)
    controller.hide()
    emit(node, 'below')
    expect(state(node)).toBe('pending')
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
  })

  it('keeps an element hidden while it stays in view until its next entry', async () => {
    const node = el()
    const controller = reveal(node)
    await revealed(node)
    controller.hide()
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('pending')
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
  })

  it('does the same for repeat elements without a second hide event', async () => {
    const node = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    const onHide = vi.fn()
    const controller = reveal(node, { onHide })
    await revealed(node)
    controller.hide()
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
    expect(onHide).toHaveBeenCalledTimes(1)
  })

  it('hides an element that was never observed and cancels a queued show', async () => {
    const node = el()
    const queued = el()
    const controller = reveal([node, queued])
    controller.hide(node)
    expect(state(node)).toBe('pending')

    emit(queued, 'below')
    controller.show(queued).hide(queued)
    await tick()
    expect(state(queued)).toBe('pending')
    await expect(controller.finished()).resolves.toBeUndefined()
  })

  it('leaves static elements visible', async () => {
    installMotion(true)
    const node = el()
    const onHide = vi.fn()
    const controller = reveal(node, { onHide })
    emit(node, 'below')
    expect(state(node)).toBe('revealed')
    controller.hide()
    expect(state(node)).toBe('revealed')
    expect(onHide).not.toHaveBeenCalled()
  })

  it('leaves elements visible while their media query does not match', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const node = el()
    const controller = reveal(node, { media: '(min-width: 9999px)' })
    emit(node, 'below')
    controller.hide()
    expect(state(node)).toBe('revealed')
  })

  it('replays the effect with hide().show(), flushing the style once', async () => {
    const [a, b] = [el(), el()]
    const controller = reveal([a, b])
    await revealed(a)
    await revealed(b)
    const flush = vi.spyOn(document.documentElement, 'offsetHeight', 'get')
    controller.hide().show()
    expect(state(a)).toBe('pending')
    await tick()
    expect(flush).toHaveBeenCalledTimes(1)
    expect(state(a)).toBe('revealing')
    expect(state(b)).toBe('revealing')
  })

  it('hides during a transition without the old timer ending the new one', async () => {
    const node = el()
    const onEnd = vi.fn()
    const controller = reveal(node, { onEnd })
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    vi.advanceTimersByTime(30)
    controller.hide().show()
    await tick()
    vi.advanceTimersByTime(30)
    expect(state(node)).toBe('revealing')
    expect(onEnd).not.toHaveBeenCalled()
    vi.advanceTimersByTime(30)
    expect(state(node)).toBe('revealed')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })
})

describe('update', () => {
  it('merges options and applies them, keeping pending elements pending', () => {
    const node = el()
    const onShow = vi.fn()
    const controller = reveal(node, { duration: 300, onShow })
    emit(node, 'below')
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('300ms')

    expect(controller.update({ duration: 900, effect: 'zoom' })).toBe(controller)
    expect(state(node)).toBe('pending')
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('900ms')
    expect(onShow).not.toHaveBeenCalled()

    emit(node, 'in')
    expect(onShow).toHaveBeenCalledTimes(0)
  })

  it('still reveals a pending element after the rebuild', async () => {
    const node = el()
    const onShow = vi.fn()
    const controller = reveal(node, { onShow })
    emit(node, 'below')
    controller.update({ delay: 50 })
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
    expect(node.style.getPropertyValue('--reveal-delay')).toBe('50ms')
    expect(onShow).toHaveBeenCalledTimes(1)
  })

  it('keeps revealed elements revealed, hidden no more, with no new events', async () => {
    const node = el()
    const onShow = vi.fn()
    const onEnd = vi.fn()
    const onHide = vi.fn()
    const controller = reveal(node, { onShow, onEnd, onHide })
    await revealed(node)
    controller.update({ stagger: 10 }).refresh()
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealed')
    expect([onShow, onEnd, onHide].map(fn => fn.mock.calls.length)).toEqual([1, 1, 0])
  })

  it('keeps a revealed repeat element able to hide again', async () => {
    const node = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    const onHide = vi.fn()
    const controller = reveal(node, { onHide })
    await revealed(node)
    emit(node, 'in')
    controller.update({ stagger: 10 })
    expect(state(node)).toBe('revealed')
    emit(node, 'in')
    emit(node, 'below')
    expect(state(node)).toBe('pending')
    expect(onHide).toHaveBeenCalledTimes(1)
  })

  it('finishes a transition that was running during the rebuild', async () => {
    const node = el()
    const onEnd = vi.fn()
    const controller = reveal(node, { onEnd })
    emit(node, 'below')
    emit(node, 'in')
    await tick()
    controller.update({ duration: 100 })
    expect(state(node)).toBe('revealing')
    vi.advanceTimersByTime(700)
    expect(state(node)).toBe('revealed')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('keeps what was queued waiting for its cascade while rebuilding', async () => {
    const node = el()
    const controller = reveal(node)
    emit(node, 'below')
    controller.show().update({ duration: 200 })
    expect(state(node)).toBe('pending')
    await tick()
    expect(state(node)).toBe('revealing')
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('200ms')
  })

  it('shows pending elements right away when the new options make them static', () => {
    const node = el()
    const controller = reveal(node)
    emit(node, 'below')
    expect(state(node)).toBe('pending')
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    controller.update({ media: '(min-width: 9999px)' })
    expect(state(node)).toBe('revealed')
  })

  it('destroys and leaves content visible when an option is rejected', () => {
    const node = el()
    class Strict {
      constructor(_: unknown, options: IntersectionObserverInit = {}) {
        if (options.rootMargin === 'foo') throw new SyntaxError('bad')
      }
      observe = () => {}
      unobserve = () => {}
      disconnect = () => {}
    }
    vi.stubGlobal('IntersectionObserver', Strict)
    const controller = reveal(node)
    controller.update({ rootMargin: 'foo' })
    expect(controller.elements).toEqual([])
    expect(state(node)).toBeNull()
  })
})

describe('refresh', () => {
  it('adds new matches and drops disconnected elements, keeping options', async () => {
    const first = el()
    const second = el()
    const controller = reveal('[data-reveal]', { duration: 250 })
    emit(first, 'below')
    emit(second, 'below')
    expect(controller.elements).toEqual([first, second])

    const added = el()
    second.remove()
    expect(controller.refresh()).toBe(controller)
    expect(controller.elements).toEqual([first, added])
    expect(state(first)).toBe('pending')
    expect(state(second)).toBeNull()
    expect(second.style.getPropertyValue('--reveal-duration')).toBe('')
    expect(added.style.getPropertyValue('--reveal-duration')).toBe('250ms')
    emit(added, 'below')
    expect(state(added)).toBe('pending')
  })

  it('settles finished() for an element that leaves while revealing', async () => {
    const node = el()
    const controller = reveal([node])
    emit(node, 'below')
    controller.show()
    const done = vi.fn()
    void controller.finished().then(done)
    node.remove()
    controller.refresh()
    await tick()
    await tick()
    expect(done).toHaveBeenCalled()
  })
})

describe('finished', () => {
  it('resolves at once when nothing is queued or revealing', async () => {
    const node = el()
    const controller = reveal(node)
    await expect(controller.finished()).resolves.toBeUndefined()
    emit(node, 'below')
    await expect(controller.finished()).resolves.toBeUndefined()
  })

  it('resolves when the transitions end', async () => {
    const node = el()
    const controller = reveal(node)
    emit(node, 'below')
    controller.show()
    const done = vi.fn()
    void controller.finished().then(done)
    await tick()
    await tick()
    expect(done).not.toHaveBeenCalled()
    vi.advanceTimersByTime(700)
    await tick()
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('resolves on destroy in the middle of a transition and when hidden', async () => {
    const node = el()
    const other = el()
    const controller = reveal([node, other])
    emit(node, 'below')
    emit(other, 'below')
    controller.show(node)
    await tick()
    const done = vi.fn()
    void controller.finished().then(done)
    controller.destroy()
    await tick()
    expect(done).toHaveBeenCalledTimes(1)

    const again = reveal(other)
    emit(other, 'below')
    again.show()
    const second = vi.fn()
    void again.finished().then(second)
    again.hide()
    await tick()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('resolves when reduced motion shows everything at once', async () => {
    const node = el()
    const controller = reveal(node)
    emit(node, 'below')
    controller.show()
    const done = vi.fn()
    void controller.finished().then(done)
    setReducedMotion(true)
    await tick()
    vi.advanceTimersByTime(700)
    await tick()
    expect(done).toHaveBeenCalled()
  })
})

describe('autoReveal controller', () => {
  it('delegates to its elements', async () => {
    const a = el()
    const b = el()
    const onShow = vi.fn()
    const controller = autoReveal({ onShow, observe: false })
    expect(controller.elements).toEqual([a, b])
    emit(a, 'below')
    emit(b, 'below')

    expect(controller.show(a)).toBe(controller)
    await tick()
    expect(state(a)).toBe('revealing')
    expect(state(b)).toBe('pending')
    vi.advanceTimersByTime(700)
    await expect(controller.finished()).resolves.toBeUndefined()

    controller.hide('[data-reveal]')
    expect(state(a)).toBe('pending')
    controller.show().hide(null)
    await tick()
    expect(state(b)).toBe('revealing')
    expect(onShow).toHaveBeenCalledTimes(3)

    controller.destroy()
    expect(controller.elements).toEqual([])
    expect(controller.refresh()).toBe(controller)
    expect(state(a)).toBeNull()
  })

  it('applies update to elements added later and refresh picks them up', () => {
    const first = el()
    const controller = autoReveal({ observe: false, duration: 100 })
    controller.update({ duration: 700 })
    expect(first.style.getPropertyValue('--reveal-duration')).toBe('700ms')

    const later = el()
    expect(controller.refresh()).toBe(controller)
    expect(later.style.getPropertyValue('--reveal-duration')).toBe('700ms')
    expect(controller.elements).toEqual([first, later])
    controller.destroy()
  })

  it('applies update to elements added by the observer', async () => {
    vi.useRealTimers()
    const controller = autoReveal({ duration: 100 })
    controller.update({ duration: 800 })
    const later = el()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(later.style.getPropertyValue('--reveal-duration')).toBe('800ms')
    controller.destroy()
  })

  it('drops disconnected elements on refresh', () => {
    const first = el()
    const second = el()
    const controller = autoReveal({ observe: false })
    second.remove()
    controller.refresh()
    expect(controller.elements).toEqual([first])
    controller.destroy()
  })
})

describe('custom effects and presets', () => {
  it('leaves an unknown data-reveal value alone and takes the effect only when empty', () => {
    const custom = el({ 'data-reveal': 'tilt' })
    const empty = el()
    const controller = reveal([custom, empty], { effect: 'zoom' })
    expect(custom.getAttribute('data-reveal')).toBe('tilt')
    expect(empty.getAttribute('data-reveal')).toBe('zoom')
    controller.destroy()
    expect(custom.getAttribute('data-reveal')).toBe('tilt')
  })

  it('accepts effect names of your own', () => {
    const node = el()
    reveal(node, { effect: 'tilt' })
    expect(node.getAttribute('data-reveal')).toBe('tilt')
  })

  it('applies presets: attributes win, then the preset, then the call', () => {
    const hero = el({ 'data-reveal': 'hero', 'data-reveal-duration': '111' })
    const plain = el({ 'data-reveal': 'up' })
    const controller = reveal([hero, plain], {
      duration: 300,
      delay: 40,
      presets: { hero: { effect: 'up blur', duration: 900, delay: 70, distance: '2rem' } },
    })
    expect(hero.getAttribute('data-reveal')).toBe('up blur')
    expect(hero.style.getPropertyValue('--reveal-duration')).toBe('111ms')
    expect(hero.style.getPropertyValue('--reveal-delay')).toBe('70ms')
    expect(hero.style.getPropertyValue('--reveal-distance')).toBe('2rem')
    expect(plain.getAttribute('data-reveal')).toBe('up')
    expect(plain.style.getPropertyValue('--reveal-duration')).toBe('300ms')
    expect(plain.style.getPropertyValue('--reveal-distance')).toBe('')

    controller.destroy()
    expect(hero.getAttribute('data-reveal')).toBe('hero')
    expect(hero.getAttribute('style')).toBeNull()
  })

  it('falls back to the call effect for a preset without one, and honors repeat', () => {
    const node = el({ 'data-reveal': 'soft' })
    reveal(node, { effect: 'fade', presets: { soft: { repeat: true } } })
    expect(node.getAttribute('data-reveal')).toBe('fade')
    emit(node, 'below')
    emit(node, 'in')
    emit(node, 'below')
    expect(state(node)).toBe('pending')
  })

  it('matches own keys only', () => {
    const node = el({ 'data-reveal': 'constructor' })
    const proto = el({ 'data-reveal': 'toString' })
    reveal([node, proto], { effect: 'zoom', presets: { hero: { effect: 'fade' } } })
    expect(node.getAttribute('data-reveal')).toBe('constructor')
    expect(proto.getAttribute('data-reveal')).toBe('toString')
  })

  it('updates presets with update()', () => {
    const node = el({ 'data-reveal': 'hero' })
    const controller = reveal(node, { presets: { hero: { effect: 'fade' } } })
    expect(node.getAttribute('data-reveal')).toBe('fade')
    controller.update({ presets: { hero: { effect: 'zoom' } } })
    expect(node.getAttribute('data-reveal')).toBe('zoom')
    controller.destroy()
    expect(node.getAttribute('data-reveal')).toBe('hero')
  })
})

describe('callbacks that throw or call back into the controller', () => {
  const stubReport = () => {
    const report = vi.fn()
    vi.stubGlobal('reportError', report)
    return report
  }

  it('reports a throwing callback and keeps the whole batch going', async () => {
    const report = stubReport()
    const [a, b, c] = [el(), el(), el()]
    const error = new Error('boom')
    const controller = reveal([a, b, c], {
      onShow: element => {
        if (element === a) throw error
      },
    })
    ;[a, b, c].forEach(node => emit(node, 'below'))
    controller.show()
    await tick()
    expect([a, b, c].map(state)).toEqual(['revealing', 'revealing', 'revealing'])
    expect(report).toHaveBeenCalledWith(error)

    const done = vi.fn()
    void controller.finished().then(done)
    vi.advanceTimersByTime(700)
    await tick()
    expect([a, b, c].map(state)).toEqual(['revealed', 'revealed', 'revealed'])
    expect(done).toHaveBeenCalled()
  })

  it('rethrows in a microtask when reportError does not exist', async () => {
    vi.stubGlobal('reportError', undefined)
    const thrown: Array<() => void> = []
    vi.stubGlobal('queueMicrotask', (task: () => void) => thrown.push(task))
    const node = el()
    const error = new Error('late')
    reveal(node, {
      onShow: () => {
        throw error
      },
      onEnd: () => {
        throw error
      },
    })
    expect(() => emit(node, 'in')).not.toThrow()
    expect(state(node)).toBe('revealed')
    expect(thrown).toHaveLength(2)
    expect(() => thrown[0]!()).toThrow(error)
  })

  it('survives destroy inside onShow, in a cascade and in the instant path', async () => {
    const [a, b] = [el(), el()]
    const controller: ReturnType<typeof reveal> = reveal([a, b], {
      onShow: () => controller.destroy(),
    })
    emit(a, 'below')
    emit(b, 'below')
    controller.show()
    await tick()
    expect([state(a), state(b)]).toEqual([null, null])
    await expect(controller.finished()).resolves.toBeUndefined()

    const inView = el()
    const onEnd = vi.fn()
    const instant: ReturnType<typeof reveal> = reveal(inView, {
      onShow: () => instant.destroy(),
      onEnd,
    })
    emit(inView, 'in')
    expect(state(inView)).toBeNull()
    expect(onEnd).not.toHaveBeenCalled()
  })

  it('survives destroy inside onEnd and onHide', async () => {
    const node = el({ 'data-reveal': '', 'data-reveal-repeat': '' })
    const controller: ReturnType<typeof reveal> = reveal(node, {
      onEnd: () => controller.destroy(),
    })
    await revealed(node)
    expect(state(node)).toBeNull()

    const other = el()
    const second: ReturnType<typeof reveal> = reveal(other, { onHide: () => second.destroy() })
    await revealed(other)
    expect(() => second.hide()).not.toThrow()
    expect(state(other)).toBeNull()
  })

  it('stops hide() on elements that were released by a callback', async () => {
    const [a, b] = [el(), el()]
    const controller: ReturnType<typeof reveal> = reveal([a, b], {
      onHide: () => controller.destroy(),
    })
    await revealed(a)
    await revealed(b)
    controller.hide()
    expect([state(a), state(b)]).toEqual([null, null])
  })

  it('does not finish a transition that a callback hid', async () => {
    const node = el()
    const onEnd = vi.fn()
    const controller: ReturnType<typeof reveal> = reveal(node, {
      onShow: () => controller.hide(),
      onEnd,
    })
    emit(node, 'below')
    controller.show()
    await tick()
    vi.advanceTimersByTime(700)
    expect(state(node)).toBe('pending')
    expect(onEnd).not.toHaveBeenCalled()
    await expect(controller.finished()).resolves.toBeUndefined()
  })

  it('allows update and refresh inside callbacks', async () => {
    const node = el()
    const controller: ReturnType<typeof reveal> = reveal(node, {
      onShow: () => controller.update({ duration: 200 }).refresh(),
    })
    emit(node, 'below')
    controller.show()
    await tick()
    vi.advanceTimersByTime(700)
    expect(state(node)).toBe('revealed')
  })

  it('stops the media handler when a callback destroys the controller', () => {
    const listeners: Array<(event?: unknown) => void> = []
    let matches = true
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return query.includes('reduce') ? false : matches
      },
      media: query,
      addEventListener: (_: string, fn: (event?: unknown) => void) => listeners.push(fn),
      removeEventListener: () => {},
    }))
    const [a, b] = [el(), el()]
    const controller: ReturnType<typeof reveal> = reveal([a, b], {
      media: '(min-width: 1px)',
      onShow: () => controller.destroy(),
    })
    emit(a, 'below')
    emit(b, 'below')
    expect([state(a), state(b)]).toEqual(['pending', 'pending'])
    matches = false
    expect(() => listeners.forEach(fn => fn({ matches: false }))).not.toThrow()
    expect([state(a), state(b)]).toEqual([null, null])
  })
})

describe('rebuilds', () => {
  it('only treats an observer that rejects an option as a rejection', () => {
    const node = el({ 'data-reveal': 'x' })
    const controller = reveal(node)
    const hostile = new Proxy(
      {},
      {
        getOwnPropertyDescriptor: () => {
          throw new Error('presets')
        },
      }
    )
    expect(() => controller.update({ presets: hostile as never })).toThrow('presets')
    controller.destroy()
    expect(node.getAttribute('data-reveal')).toBe('x')
    expect(node.getAttribute('style')).toBeNull()
  })

  it('does not start what other controllers queued', async () => {
    const [a, b] = [el(), el()]
    const first = reveal([a, b], { stagger: 80 })
    emit(a, 'below')
    emit(b, 'below')
    first.show()
    reveal(el()).update({ delay: 1 })
    reveal([el()]).refresh()
    expect([state(a), state(b)]).toEqual(['pending', 'pending'])
    await tick()
    expect([state(a), state(b)]).toEqual(['revealing', 'revealing'])
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('80ms')
  })

  it('keeps controlled elements that no longer match and adds new matches', () => {
    const node = el({ 'data-reveal': 'hero' })
    const controller = reveal('[data-reveal="hero"]', { presets: { hero: { effect: 'fade' } } })
    expect(node.getAttribute('data-reveal')).toBe('fade')
    const added = el({ 'data-reveal': 'hero' })
    const gone = el({ 'data-reveal': 'hero' })
    controller.refresh()
    expect(controller.elements).toEqual([node, gone, added])
    gone.remove()
    controller.refresh()
    expect(controller.elements).toEqual([node, added])
    expect(node.getAttribute('data-reveal')).toBe('fade')
    controller.destroy()
    expect(node.getAttribute('data-reveal')).toBe('hero')
  })

  const text = () => {
    const node = el({ 'data-reveal': 'up', 'data-reveal-split': 'words' })
    node.innerHTML = 'Hello <em>brave</em> world'
    return node
  }

  it('leaves the split of revealing and revealed elements in place', async () => {
    const node = text()
    const original = node.outerHTML
    const controller = reveal(node, { stagger: 0 })
    emit(node, 'below')
    const segments = () => [...node.querySelectorAll('[data-reveal-segment]')]
    const first = segments()
    expect(first.length).toBeGreaterThan(0)

    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
    controller.update({ duration: 100 }).update({ delay: 5 }).refresh()
    expect(segments()).toEqual(first)

    vi.advanceTimersByTime(700)
    expect(state(node)).toBe('revealed')
    controller.update({ duration: 300 })
    expect(segments()).toEqual(first)
    expect(node.hasAttribute('data-reveal-split-active')).toBe(true)

    controller.destroy()
    expect(node.outerHTML).toBe(original)
  })

  it('keeps the cascade delay of a running transition', async () => {
    const [a, b] = [el(), el()]
    const controller = reveal([a, b], { stagger: 80 })
    emit(a, 'below')
    emit(b, 'below')
    controller.show()
    await tick()
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('80ms')
    controller.update({ duration: 100 })
    expect(b.style.getPropertyValue('--reveal-delay')).toBe('80ms')
    controller.destroy()
    expect(b.getAttribute('style')).toBeNull()
  })

  it('removes a variable when an option is set back to undefined', () => {
    const node = el()
    const controller = reveal(node, { duration: 300 })
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('300ms')
    controller.update({ duration: undefined } as never)
    expect(node.style.getPropertyValue('--reveal-duration')).toBe('')
  })
})

describe('flush work', () => {
  it('forces a style flush only after a manual hide', async () => {
    const [a, b] = [el(), el()]
    const controller = reveal([a, b])
    const flush = vi.spyOn(document.documentElement, 'offsetHeight', 'get')
    emit(a, 'below')
    emit(b, 'below')
    controller.show()
    await tick()
    expect(flush).not.toHaveBeenCalled()
    await revealed(a)
    controller.hide().show()
    await tick()
    controller.show()
    await tick()
    expect(flush).toHaveBeenCalledTimes(1)
  })

  it('reads transition times once every state of the batch is set', async () => {
    const nodes = [el(), el(), el()]
    const controller = reveal(nodes)
    nodes.forEach(node => emit(node, 'below'))
    const seen: string[][] = []
    const real = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) => {
      seen.push(nodes.map(state) as string[])
      return real(node, pseudo)
    })
    controller.show()
    await tick()
    expect(seen.length).toBeGreaterThan(0)
    seen.forEach(states => expect(states).toEqual(['revealing', 'revealing', 'revealing']))
  })
})

describe('autoReveal refresh', () => {
  it('builds new controllers once and drops those left without elements', async () => {
    const first = el()
    const controller = autoReveal({ observe: false })
    const added = el()
    const changes: string[] = []
    new MutationObserver(records => records.forEach(record => changes.push(record.type))).observe(
      added,
      { attributes: true }
    )
    controller.refresh()
    await tick()
    expect(controller.elements).toEqual([first, added])
    expect(added.getAttribute('data-reveal')).toBe('up')
    expect(changes).toHaveLength(1)

    first.remove()
    controller.refresh()
    expect(controller.elements).toEqual([added])
    expect(first.hasAttribute('data-reveal-state')).toBe(false)
    controller.destroy()
  })
})

describe('second review', () => {
  it('keeps the cascade delay of the batch when a callback updates the controller', async () => {
    const nodes = [el(), el(), el()]
    let calls = 0
    const controller = reveal('[data-reveal]', {
      stagger: 100,
      onShow: () => void (calls++ === 0 && controller.update({ threshold: 0 })),
    })
    nodes.forEach(node => emit(node, 'below'))
    controller.show()
    await tick()
    expect(nodes.map(node => node.style.getPropertyValue('--reveal-delay'))).toEqual([
      '',
      '100ms',
      '200ms',
    ])
    controller.destroy()
  })

  it('resolves finished() for two controllers on the same element', async () => {
    const node = el()
    const first = reveal(node)
    const second = reveal(node)
    emit(node, 'below')
    first.show()
    second.show()
    const done = Promise.all([first.finished(), second.finished()])
    await tick()
    vi.advanceTimersByTime(2000)
    await expect(done).resolves.toHaveLength(2)
    first.destroy()
    second.destroy()
  })

  it('reveals an element that comes back after a refresh without an observer', () => {
    const node = el()
    const controller = autoReveal({ observe: false })
    node.remove()
    expect(controller.refresh().elements).toEqual([])
    document.body.append(node)
    expect(controller.refresh().elements).toEqual([node])
    controller.destroy()
  })

  it('sends no event for an element its callback released', () => {
    const node = el()
    const listener = vi.fn()
    node.addEventListener('reveal:show', listener)
    const controller = reveal(node, { onShow: () => controller.destroy() })
    controller.show()
    expect(listener).not.toHaveBeenCalled()
  })
})
