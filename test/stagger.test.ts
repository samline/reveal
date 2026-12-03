import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clusterIndexes, staggerDelays } from '../src/core/reveal.js'
import { reveal } from '../src/index.js'
import { el, emit, installMock, installMotion, tick } from './helpers.js'

beforeEach(() => {
  installMock()
  installMotion(false)
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('staggerDelays', () => {
  it('follows document order by default', () => {
    expect(staggerDelays(4, { stagger: 100 })).toEqual([0, 100, 200, 300])
  })

  it('handles one item and no stagger', () => {
    expect(staggerDelays(1, { stagger: 100, from: 'center' })).toEqual([0])
    expect(staggerDelays(1, { stagger: 100, from: 'random' })).toEqual([0])
    expect(staggerDelays(3, { stagger: 0 })).toEqual([0, 0, 0])
  })

  it('supports every origin', () => {
    expect(staggerDelays(4, { stagger: 100, from: 'end' })).toEqual([300, 200, 100, 0])
    expect(staggerDelays(5, { stagger: 100, from: 'center' })).toEqual([200, 100, 0, 100, 200])
    expect(staggerDelays(5, { stagger: 100, from: 'edges' })).toEqual([0, 100, 200, 100, 0])
  })

  it('normalizes ties of an even count to start at 0', () => {
    expect(staggerDelays(4, { stagger: 100, from: 'center' })).toEqual([100, 0, 0, 100])
    expect(staggerDelays(4, { stagger: 100, from: 'edges' })).toEqual([0, 100, 100, 0])
  })

  it('shuffles with the given source of randomness', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const delays = staggerDelays(4, { stagger: 10, from: 'random' })
    vi.restoreAllMocks()
    expect([...delays].sort((a, b) => a - b)).toEqual([0, 10, 20, 30])
    expect(delays).not.toEqual([0, 10, 20, 30])
    expect(staggerDelays(3, { stagger: 10, from: 'random' }).length).toBe(3)
  })

  it('spaces the gaps with ease while keeping the total', () => {
    expect(staggerDelays(5, { stagger: 100, ease: 'out' })).toEqual([0, 175, 300, 375, 400])
  })

  it('scales the cascade down to max', () => {
    expect(staggerDelays(5, { stagger: 100, max: 200 })).toEqual([0, 50, 100, 150, 200])
    expect(staggerDelays(5, { stagger: 100, max: 1000 })).toEqual([0, 100, 200, 300, 400])
    expect(staggerDelays(3, { stagger: 100, max: 0 })).toEqual([0, 100, 200])
  })

  it('measures positions in a grid', () => {
    const cells = [
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 1, col: 1 },
      { row: 1, col: 2 },
      { row: 2, col: 0 },
      { row: 2, col: 1 },
      { row: 2, col: 2 },
    ]
    expect(staggerDelays(9, { stagger: 10, cells })).toEqual([0, 10, 20, 10, 20, 30, 20, 30, 40])
    expect(staggerDelays(9, { stagger: 10, cells, from: 'end' })).toEqual([
      40, 30, 20, 30, 20, 10, 20, 10, 0,
    ])
    const center = staggerDelays(9, { stagger: 10, cells, from: 'center' })
    expect(center[4]).toBe(0)
    expect(Math.max(...center)).toBe(Math.max(center[0]!, center[8]!))
    const edges = staggerDelays(9, { stagger: 10, cells, from: 'edges' })
    expect(edges[0]).toBe(0)
    expect(edges[4]).toBe(Math.max(...edges))
  })
})

describe('clusterIndexes', () => {
  it('groups values within the tolerance', () => {
    expect(clusterIndexes([0, 1, 1.5, 40, 41, 80])).toEqual([0, 0, 0, 1, 1, 2])
    expect(clusterIndexes([40, 0, 41])).toEqual([1, 0, 1])
    expect(clusterIndexes([])).toEqual([])
  })
})

const place = (node: HTMLElement, top: number, left: number) => {
  Object.defineProperty(node, 'offsetTop', { value: top })
  Object.defineProperty(node, 'offsetLeft', { value: left })
}

const run = async (items: HTMLElement[]) => {
  items.forEach(item => emit(item, 'below'))
  items.forEach(item => emit(item, 'in'))
  await tick()
}

const delays = (items: HTMLElement[]) =>
  items.map(item => item.style.getPropertyValue('--reveal-delay'))

describe('stagger patterns in the cascade', () => {
  it('reads the origin, easing and cap from the container', async () => {
    const list = document.body.appendChild(document.createElement('ul'))
    list.setAttribute('data-reveal-stagger', '100')
    list.setAttribute('data-reveal-stagger-from', 'end')
    const items = [1, 2, 3].map(() => el(undefined, list))
    reveal(items)
    await run(items)
    expect(delays(items)).toEqual(['200ms', '100ms', ''])

    list.setAttribute('data-reveal-stagger-max', '100')
    list.setAttribute('data-reveal-stagger-ease', 'out')
    const more = [1, 2, 3].map(() => el(undefined, list))
    reveal(more)
    await run(more)
    expect(delays(more)).toEqual(['100ms', '75ms', ''])
  })

  it('uses the options without a container and ignores invalid values', async () => {
    const items = [el(), el(), el()]
    reveal(items, { stagger: 50, staggerFrom: 'center' })
    await run(items)
    expect(delays(items)).toEqual(['50ms', '', '50ms'])

    const list = document.body.appendChild(document.createElement('ul'))
    list.setAttribute('data-reveal-stagger', '50')
    list.setAttribute('data-reveal-stagger-from', 'nope')
    const others = [el(undefined, list), el(undefined, list)]
    reveal(others)
    await run(others)
    expect(delays(others)).toEqual(['', '50ms'])
  })

  it('does not mix calls with different patterns', async () => {
    const a = [el(), el()]
    const b = [el(), el()]
    reveal(a, { stagger: 50 })
    reveal(b, { stagger: 50, staggerFrom: 'end' })
    await run([...a, ...b])
    expect(delays(a)).toEqual(['', '50ms'])
    expect(delays(b)).toEqual(['50ms', ''])
  })

  it('cascades over rows and columns measured from the layout', async () => {
    const list = document.body.appendChild(document.createElement('ul'))
    list.setAttribute('data-reveal-stagger', '10')
    list.setAttribute('data-reveal-stagger-grid', '')
    list.setAttribute('data-reveal-stagger-from', 'center')
    const items = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(() => el(undefined, list))
    items.forEach((item, i) => place(item, Math.floor(i / 3) * 100 + (i % 2), (i % 3) * 100))
    reveal(items)
    await run(items)
    const values = delays(items)
    expect(values[4]).toBe('')
    expect(values.filter(value => value === '').length).toBe(1)
    expect(values[0]).toBe(values[8])
  })

  it('waits for the cascade of a repeated item to reset', async () => {
    const items = [
      el({ 'data-reveal': '', 'data-reveal-repeat': '' }),
      el({ 'data-reveal': '', 'data-reveal-repeat': '' }),
    ]
    reveal(items, { stagger: 80, staggerFrom: 'end' })
    await run(items)
    expect(delays(items)).toEqual(['80ms', ''])
    emit(items[0]!, 'below')
    emit(items[0]!, 'in')
    await tick()
    expect(delays(items)[0]).toBe('')
  })

  it('measures items inside different offset parents by adding the chain up', async () => {
    const list = document.body.appendChild(document.createElement('ul'))
    list.setAttribute('data-reveal-stagger', '10')
    list.setAttribute('data-reveal-stagger-grid', '')
    const cards = [0, 1, 2, 3].map(() => el(undefined, list))
    // Each card is a positioned parent: items inside all measure (0, 0) on their own.
    const items = cards.map(card => el(undefined, card))
    cards.forEach((card, i) => place(card, Math.floor(i / 2) * 100, (i % 2) * 100))
    items.forEach((item, i) => {
      place(item, 0, 0)
      Object.defineProperty(item, 'offsetParent', { value: cards[i] })
    })
    const inner = items.map(item => item)
    reveal(inner)
    await run(inner)
    // Diagonal wave over a 2 x 2 grid: 0, 10, 10, 20.
    expect(delays(inner)).toEqual(['', '10ms', '10ms', '20ms'])
  })
})
