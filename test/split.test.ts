import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { autoReveal, reveal } from '../src/index.js'
import { el, emit, installMock, installMotion, state, tick } from './helpers.js'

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

const split = (html: string, attributes: Record<string, string> = {}) => {
  const node = el({ 'data-reveal': '', ...attributes })
  node.innerHTML = html
  return node
}

const hidden = (node: Element) => {
  emit(node, 'below')
  return node
}

const segments = (node: Element) =>
  Array.from(node.querySelectorAll('[data-reveal-segment]')).map(item => item.textContent)

describe('split words', () => {
  it('wraps words, keeps whitespace and attaches punctuation', () => {
    const node = split('Hello, world! (Really) "quoted" — ok', { 'data-reveal-split': 'words' })
    reveal(node)
    hidden(node)
    expect(segments(node)).toEqual(['Hello,', 'world!', '(Really)', '"quoted"', '—', 'ok'])
    const visual = node.querySelector('[data-reveal-split-visual]')!
    expect(visual.getAttribute('aria-hidden')).toBe('true')
    expect(visual.textContent).toBe('Hello, world! (Really) "quoted" — ok')
    expect(node.querySelector('[data-reveal-split-text]')!.textContent).toBe(
      'Hello, world! (Really) "quoted" — ok'
    )
    expect(node.getAttribute('data-reveal-split-active')).toBe('words')
    const indexes = Array.from(node.querySelectorAll<HTMLElement>('[data-reveal-segment]')).map(
      item => item.style.getPropertyValue('--reveal-index')
    )
    expect(indexes).toEqual(['0', '1', '2', '3', '4', '5'])
  })

  it('takes the mode from the option and lets the attribute win', () => {
    const a = split('one two')
    const b = split('one two', { 'data-reveal-split': 'chars' })
    reveal([a, b], { split: 'words' })
    hidden(a)
    hidden(b)
    expect(a.getAttribute('data-reveal-split-active')).toBe('words')
    expect(b.getAttribute('data-reveal-split-active')).toBe('chars')
  })

  it('descends into inline formatting and indexes across the element', () => {
    const node = split('Big <em>bold idea</em> now<br>again')
    reveal(node, { split: 'words' })
    hidden(node)
    expect(segments(node)).toEqual(['Big', 'bold', 'idea', 'now', 'again'])
    expect(node.querySelector('em')!.querySelectorAll('[data-reveal-segment]').length).toBe(2)
  })

  it('decides before touching anything: images, nested reveals, languages and focus stay whole', () => {
    const cases = [
      'Built by <img alt="Acme" src="x.png"> people',
      'outer <em data-reveal="fade">inner</em> text',
      'Hello <span lang="fr">monde</span>',
      'an <abbr title="x">abbr</abbr> here',
      'text <span tabindex="0">focus</span>',
      '<div>only block</div>',
    ]
    const nodes = cases.map(html => split(html, { 'data-reveal-split': 'words' }))
    const before = nodes.map(node => node.innerHTML)
    // The nested [data-reveal] is not part of this call.
    reveal(nodes)
    nodes.forEach(hidden)
    expect(nodes.map(node => node.innerHTML)).toEqual(before)
    expect(nodes.some(node => node.hasAttribute('data-reveal-split-active'))).toBe(false)
  })

  it('does not split without Intl.Segmenter', () => {
    const intl = Intl as unknown as { Segmenter?: unknown }
    const original = intl.Segmenter
    intl.Segmenter = undefined // simulate an old browser
    try {
      const node = split('Hello, world', { 'data-reveal-split': 'chars' })
      reveal(node)
      hidden(node)
      expect(node.innerHTML).toBe('Hello, world')
      expect(state(node)).toBe('pending')
    } finally {
      intl.Segmenter = original
    }
  })

  it('falls back to the default locale for an invalid lang', () => {
    const node = split('one two', { 'data-reveal-split': 'words', lang: 'not a locale!!' })
    reveal(node)
    hidden(node)
    expect(segments(node)).toEqual(['one', 'two'])
  })
})

describe('split copy for assistive tech', () => {
  it('turns a line break into a space and hides itself inline', () => {
    const node = split('one<br>two <em>three</em>', { 'data-reveal-split': 'words' })
    reveal(node)
    hidden(node)
    const copy = node.querySelector<HTMLElement>('[data-reveal-split-text]')!
    expect(copy.textContent).toBe('one two three')
    expect(copy.style.position).toBe('absolute')
    expect(copy.style.overflow).toBe('hidden')
  })
})

describe('split chars', () => {
  it('keeps joining scripts whole and splits the rest', () => {
    const node = split('مرحبا hello', { 'data-reveal-split': 'chars' })
    reveal(node)
    hidden(node)
    expect(segments(node)).toEqual(['مرحبا', 'h', 'e', 'l', 'l', 'o'])
  })

  it('uses words above 400 characters', () => {
    const node = split(Array.from({ length: 90 }, () => 'word').join(' '), {
      'data-reveal-split': 'chars',
    })
    reveal(node)
    hidden(node)
    expect(node.getAttribute('data-reveal-split-active')).toBe('words')
    expect(node.querySelectorAll('[data-reveal-word]').length).toBe(0)
    expect(segments(node).length).toBe(90)
  })

  it('wraps words and splits graphemes', () => {
    const node = split('Hi 👍🏽 café', { 'data-reveal-split': 'chars' })
    reveal(node)
    hidden(node)
    expect(node.querySelectorAll('[data-reveal-word]').length).toBe(3)
    expect(segments(node)).toEqual(['H', 'i', '👍🏽', 'c', 'a', 'f', 'é'])
  })

  it('splits Japanese into words', () => {
    const node = split('今日は天気です', { 'data-reveal-split': 'chars', lang: 'ja' })
    reveal(node)
    hidden(node)
    expect(segments(node).join('')).toBe('今日は天気です')
    expect(node.querySelectorAll('[data-reveal-word]').length).toBeGreaterThan(1)
  })
})

describe('split lifecycle', () => {
  it('never touches elements that are not hidden', () => {
    const inView = split('Hello world', { 'data-reveal-split': 'words' })
    reveal(inView)
    emit(inView, 'in')
    expect(inView.innerHTML).toBe('Hello world')
    expect(inView.hasAttribute('data-reveal-split-active')).toBe(false)
  })

  it('does not split with reduced motion or a media query that does not match', () => {
    installMotion(true)
    const node = split('Hello world', { 'data-reveal-split': 'words' })
    reveal(node)
    hidden(node)
    expect(node.innerHTML).toBe('Hello world')
  })

  it('reveals as a whole with interactive descendants', () => {
    const html = 'Read <a href="/x">more</a> now'
    const node = split(html, { 'data-reveal-split': 'words' })
    reveal(node)
    hidden(node)
    expect(node.innerHTML).toBe(html)
    expect(node.hasAttribute('data-reveal-split-active')).toBe(false)
    expect(state(node)).toBe('pending')
  })

  it('leaves elements without animatable text alone', () => {
    const empty = split('', { 'data-reveal-split': 'words' })
    const block = split('<div>only block</div>', { 'data-reveal-split': 'words' })
    reveal([empty, block])
    hidden(empty)
    hidden(block)
    expect(block.innerHTML).toBe('<div>only block</div>')
    expect(empty.innerHTML).toBe('')
  })

  it('ignores an invalid mode', () => {
    const node = split('one two', { 'data-reveal-split': 'lines' })
    reveal(node)
    hidden(node)
    expect(node.innerHTML).toBe('one two')
  })

  it('splits once and restores the exact original markup on destroy', () => {
    const html = 'A <em>b <strong>c</strong></em>, d<br>e'
    const node = split(html, { 'data-reveal-split': 'chars', 'data-reveal-repeat': '' })
    const before = node.outerHTML
    const stop = reveal(node)
    hidden(node)
    emit(node, 'in')
    emit(node, 'below')
    expect(node.querySelectorAll('[data-reveal-split-visual]').length).toBe(1)
    stop.destroy()
    expect(node.innerHTML).toBe(html)
    expect(node.outerHTML).toBe(before)
    stop.destroy()
    expect(node.outerHTML).toBe(before)
  })

  it('reveals the element, with events for the element only', async () => {
    const node = split('one two three', { 'data-reveal-split': 'words' })
    const onShow = vi.fn()
    const onEnd = vi.fn()
    reveal(node, { onShow, onEnd })
    hidden(node)
    emit(node, 'in')
    await tick()
    expect(state(node)).toBe('revealing')
    vi.advanceTimersByTime(60)
    expect(state(node)).toBe('revealed')
    expect(onShow).toHaveBeenCalledWith(node)
    expect(onEnd).toHaveBeenCalledWith(node)
    expect(node.querySelectorAll('[data-reveal-segment]').length).toBe(3)
  })

  it('waits for the last segment before it is revealed', async () => {
    const node = split('one two three', { 'data-reveal-split': 'words' })
    reveal(node)
    hidden(node)
    const last = node.querySelectorAll('[data-reveal-segment]')[2]!
    const real = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation(((target: Element) =>
      target === last
        ? ({ transitionDuration: '0.6s', transitionDelay: '0.9s' } as CSSStyleDeclaration)
        : real(target)) as typeof window.getComputedStyle)
    emit(node, 'in')
    await tick()
    vi.advanceTimersByTime(1000)
    expect(state(node)).toBe('revealing')
    vi.advanceTimersByTime(600)
    expect(state(node)).toBe('revealed')
  })
})

describe('split timing', () => {
  const variable = (node: HTMLElement, name: string) => node.style.getPropertyValue(name)

  it('gives the CSS the count and leaves the defaults alone', () => {
    const node = split('one two three', { 'data-reveal-split': 'words' })
    reveal(node)
    hidden(node)
    expect(variable(node, '--reveal-split-count')).toBe('3')
    expect(variable(node, '--reveal-split-stagger')).toBe('')
    expect(variable(node, '--reveal-split-max')).toBe('')
  })

  it('sets the step and the cap from the attributes, and 0 removes the cap', () => {
    const a = split('one two three', {
      'data-reveal-split': 'words',
      'data-reveal-split-stagger': '120',
      'data-reveal-split-max': '400',
    })
    const b = split('one two', { 'data-reveal-split': 'words', 'data-reveal-split-max': '0' })
    reveal([a, b])
    hidden(a)
    hidden(b)
    expect(variable(a, '--reveal-split-stagger')).toBe('120ms')
    expect(variable(a, '--reveal-split-max')).toBe('400ms')
    expect(Number.parseFloat(variable(b, '--reveal-split-max'))).toBeGreaterThan(1e6)
  })

  it('restores the inline variables on destroy', () => {
    const node = split('one two', {
      'data-reveal-split': 'words',
      'data-reveal-split-stagger': '90',
    })
    const stop = reveal(node)
    hidden(node)
    stop.destroy()
    expect(variable(node, '--reveal-split-stagger')).toBe('')
    expect(variable(node, '--reveal-split-count')).toBe('')
  })
})

describe('split restore and generated markup', () => {
  it('leaves content replaced after the split alone and restores the others', () => {
    const a = split('one <em>two</em>', { 'data-reveal-split': 'words' })
    const b = split('three four', { 'data-reveal-split': 'words' })
    const stop = reveal([a, b])
    hidden(a)
    hidden(b)
    a.innerHTML = 'brand <b>new</b> content'
    expect(() => stop.destroy()).not.toThrow()
    expect(a.innerHTML).toBe('brand <b>new</b> content')
    expect(b.innerHTML).toBe('three four')
    expect(() => stop.destroy()).not.toThrow()
  })

  it('survives a text replacement of the element', () => {
    const node = split('one two', { 'data-reveal-split': 'chars' })
    const stop = reveal(node)
    hidden(node)
    node.textContent = 'changed'
    stop.destroy()
    expect(node.innerHTML).toBe('changed')
  })

  it('never reveals the pieces of a split through a broad selector', () => {
    const node = split('one two three', { 'data-reveal-split': 'words' })
    reveal(node)
    hidden(node)
    const onShow = vi.fn()
    reveal('span', { onShow })
    emit(node.querySelector('[data-reveal-segment]')!, 'below')
    expect(node.querySelector('[data-reveal-segment]')!.hasAttribute('data-reveal-state')).toBe(
      false
    )
    expect(onShow).not.toHaveBeenCalled()
  })

  it('splits through autoReveal and restores on destroy', () => {
    const node = split('one two three', { 'data-reveal-split': 'words' })
    const before = node.innerHTML
    const controller = autoReveal({ selector: 'div' })
    hidden(node)
    expect(segments(node)).toEqual(['one', 'two', 'three'])
    controller.destroy()
    expect(node.innerHTML).toBe(before)
  })
})
