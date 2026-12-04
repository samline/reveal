import { fileURLToPath } from 'node:url'

import { expect, test } from './fixtures'

const css = fileURLToPath(new URL('../../dist/style.css', import.meta.url))

const layout = `
  <div id="top" data-reveal style="height:200px">Top</div>
  <div style="height:150vh"></div>
  <ul id="list" data-reveal-stagger="120" style="margin:0;padding:0">
    <li data-reveal style="height:80px">1</li>
    <li data-reveal style="height:80px">2</li>
    <li data-reveal style="height:80px">3</li>
  </ul>
  <div id="repeat" data-reveal="left" data-reveal-repeat style="height:200px">Repeat</div>
  <div style="height:150vh"></div>
`

const opacity = (page: import('@playwright/test').Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate(el => getComputedStyle(el).opacity)

test('content in view on load is never hidden; content below the fold reveals on entry', async ({
  load,
  page,
}) => {
  await load(layout)
  // Record every element that is ever hidden while it is inside the viewport.
  await page.evaluate(() => {
    const flashes: string[] = []
    Object.assign(window, { flashes })
    new MutationObserver(records => {
      for (const { target } of records) {
        const el = target as HTMLElement
        if (el.getAttribute?.('data-reveal-state') !== 'pending') continue
        const box = el.getBoundingClientRect()
        if (box.top < innerHeight && box.bottom > 0) flashes.push(el.textContent ?? '')
      }
    }).observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ['data-reveal-state'],
    })
  })
  await page.addStyleTag({ path: css })
  await page.addScriptTag({
    path: fileURLToPath(new URL('../../dist/browser/reveal.global.js', import.meta.url)),
  })

  await expect(page.locator('#top')).toHaveAttribute('data-reveal-state', 'revealed')
  await expect(page.locator('#list li').first()).toHaveAttribute('data-reveal-state', 'pending')
  expect(await opacity(page, '#list li')).toBe('0')

  await page.locator('#list').scrollIntoViewIfNeeded()
  await expect(page.locator('#list li').first()).not.toHaveAttribute('data-reveal-state', 'pending')
  await expect.poll(() => opacity(page, '#list li:nth-child(3)')).toBe('1')
  await expect(page.locator('#list li').nth(2)).toHaveAttribute('data-reveal-state', 'revealed')

  expect(await page.evaluate(() => (window as any).flashes)).toEqual([])
})

test('items entering together cascade in document order', async ({ load, page }) => {
  await load(layout, 'reveal')
  await page.addStyleTag({ path: css })
  await page.locator('#list').scrollIntoViewIfNeeded()
  await expect(page.locator('#list li').nth(2)).not.toHaveAttribute('data-reveal-state', 'pending')

  const delays = await page
    .locator('#list li')
    .evaluateAll(items =>
      items.map(item => getComputedStyle(item).getPropertyValue('--reveal-delay').trim())
    )
  expect(delays).toEqual(['', '120ms', '240ms'])
})

test('repeat hides on leaving and reveals again on return', async ({ load, page }) => {
  await load(layout, 'reveal')
  await page.addStyleTag({ path: css })
  const repeat = page.locator('#repeat')

  await repeat.scrollIntoViewIfNeeded()
  await expect.poll(() => opacity(page, '#repeat')).toBe('1')

  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(repeat).toHaveAttribute('data-reveal-state', 'pending')
  // `left` starts shifted to the right by the default distance.
  expect(await repeat.evaluate(el => getComputedStyle(el).translate)).toMatch(/^12px/)

  await repeat.scrollIntoViewIfNeeded()
  await expect.poll(() => opacity(page, '#repeat')).toBe('1')
})

test('reduced motion keeps everything visible', async ({ load, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await load(layout, 'reveal')
  await page.addStyleTag({ path: css })
  await expect(page.locator('#list li').first()).toHaveAttribute('data-reveal-state', 'revealed')
  expect(await opacity(page, '#list li')).toBe('1')
})

test('without the script, or when printing, content is visible', async ({ load, page }) => {
  await load(layout)
  await page.addStyleTag({ path: css })
  expect(await opacity(page, '#list li')).toBe('1')

  await page.evaluate(() =>
    document
      .querySelectorAll('[data-reveal]')
      .forEach(el => el.setAttribute('data-reveal-state', 'pending'))
  )
  expect(await opacity(page, '#list li')).toBe('0')
  await page.emulateMedia({ media: 'print' })
  expect(await opacity(page, '#list li')).toBe('1')
})

test('scrub mode follows the scroll position with CSS only', async ({ load, page }) => {
  await load(
    `<div style="height:100vh"></div>
     <div id="scrub" data-reveal="fade" data-reveal-scrub style="height:200px">Scrub</div>
     <div style="height:150vh"></div>`,
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const supported = await page.evaluate(() =>
    CSS.supports('(animation-timeline: view()) and (animation-range: entry)')
  )
  const scrub = page.locator('#scrub')
  expect(await scrub.getAttribute('data-reveal-state')).toBeNull()

  // Half-way through its entry, it is part-way visible.
  await page.evaluate(() => {
    const el = document.getElementById('scrub')!
    window.scrollTo(0, el.offsetTop - innerHeight + 100)
  })
  // Read after the next frames, once the scroll timeline has updated.
  const read = async () => {
    await page.evaluate(
      () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
    )
    return Number(await opacity(page, '#scrub'))
  }
  if (supported) {
    await expect.poll(read).toBeGreaterThan(0.2)
    expect(await read()).toBeLessThan(0.8)
  } else {
    expect(await read()).toBe(1)
  }

  await scrub.scrollIntoViewIfNeeded()
  await page.evaluate(() => window.scrollBy(0, 200))
  await expect.poll(async () => Number(await opacity(page, '#scrub'))).toBe(1)
})

const below = (inner: string) =>
  `<div style="height:150vh"></div>${inner}<div style="height:150vh"></div>`

test('a wipe reveals with a clip-path that is gone once revealed', async ({ load, page }) => {
  await load(
    below(
      '<div id="wipe" data-reveal="wipe-up" data-reveal-duration="100" style="height:100px">Wipe</div>'
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const wipe = page.locator('#wipe')
  const clip = () => wipe.evaluate(el => getComputedStyle(el).clipPath)

  await expect(wipe).toHaveAttribute('data-reveal-state', 'pending')
  expect(await clip()).toContain('inset')
  // A wipe alone does not fade.
  expect(await opacity(page, '#wipe')).toBe('1')

  await wipe.scrollIntoViewIfNeeded()
  await expect(wipe).toHaveAttribute('data-reveal-state', 'revealed')
  expect(await clip()).toBe('none')
})

test('combined effects apply each property family', async ({ load, page }) => {
  await load(
    below('<div id="both" data-reveal="up blur rotate" style="height:100px">Both</div>'),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  await expect(page.locator('#both')).toHaveAttribute('data-reveal-state', 'pending')
  const style = await page.locator('#both').evaluate(el => {
    const computed = getComputedStyle(el)
    return { translate: computed.translate, filter: computed.filter, rotate: computed.rotate }
  })
  expect(style.translate).toMatch(/^0px 12px/)
  expect(style.filter).toContain('blur')
  expect(style.rotate).not.toBe('none')
})

test('reduced motion: fade still hides, but only opacity changes', async ({ load, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await load(
    below(
      '<div id="calm" data-reveal="up blur" data-reveal-reduced="fade" style="height:100px">Calm</div>'
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const calm = page.locator('#calm')
  await expect(calm).toHaveAttribute('data-reveal-state', 'pending')
  expect(await opacity(page, '#calm')).toBe('0')
  expect(await calm.evaluate(el => getComputedStyle(el).translate)).toBe('none')
  expect(await calm.evaluate(el => getComputedStyle(el).filter)).toBe('none')

  await calm.scrollIntoViewIfNeeded()
  await expect(calm).toHaveAttribute('data-reveal-state', 'revealed')
  await expect.poll(() => opacity(page, '#calm')).toBe('1')
})

test('lifecycle events bubble from the element', async ({ load, page }) => {
  await load(
    below('<div id="evt" data-reveal data-reveal-duration="100" style="height:100px">Event</div>'),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  await page.evaluate(() => {
    const log: string[] = []
    Object.assign(window, { log })
    ;['show', 'end'].forEach(name =>
      document.addEventListener(`reveal:${name}`, event =>
        log.push(`${name}:${(event as CustomEvent).detail.animated}`)
      )
    )
  })
  await page.locator('#evt').scrollIntoViewIfNeeded()
  await expect(page.locator('#evt')).toHaveAttribute('data-reveal-state', 'revealed')
  expect(await page.evaluate(() => (window as any).log)).toEqual(['show:true', 'end:true'])
})

test('split text hides its segments, reveals them and keeps the text readable', async ({
  load,
  page,
}) => {
  await load(
    below(
      '<p id="sp" data-reveal="up" data-reveal-split="words" data-reveal-duration="100" data-reveal-split-stagger="20" style="height:100px">Split these words</p>'
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const element = page.locator('#sp')
  const segments = element.locator('[data-reveal-segment]')
  await expect(element).toHaveAttribute('data-reveal-state', 'pending')
  await expect(segments).toHaveCount(3)
  expect(await opacity(page, '#sp [data-reveal-segment]')).toBe('0')
  expect(await opacity(page, '#sp')).toBe('1')
  await expect(element.locator('[data-reveal-split-visual]')).toHaveAttribute('aria-hidden', 'true')
  await expect(element.locator('[data-reveal-split-text]')).toHaveText('Split these words')

  await element.scrollIntoViewIfNeeded()
  await expect(element).toHaveAttribute('data-reveal-state', 'revealed')
  await expect(segments.last()).toHaveCSS('opacity', '1')
})

test('stagger from the center of a grid gives the middle item the smallest delay', async ({
  load,
  page,
}) => {
  const tile = 'data-reveal style="height:60px"'
  await load(
    below(
      `<ul id="g" data-reveal-stagger="40" data-reveal-stagger-grid data-reveal-stagger-from="center" style="margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(3,1fr)">${Array.from({ length: 9 }, (_, i) => `<li ${tile}>${i}</li>`).join('')}</ul>`
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  await page.locator('#g').scrollIntoViewIfNeeded()
  await expect(page.locator('#g li').nth(8)).not.toHaveAttribute('data-reveal-state', 'pending')
  const delays = await page
    .locator('#g li')
    .evaluateAll(items =>
      items.map(
        item => parseFloat((item as HTMLElement).style.getPropertyValue('--reveal-delay')) || 0
      )
    )
  expect(delays[4]).toBe(0)
  expect(delays.filter(value => value === 0).length).toBe(1)
  expect(delays[0]).toBe(Math.max(...delays))
})

test('reduced motion: fade fades the pieces of a split element and nothing else', async ({
  load,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await load(
    below(
      '<p id="sf" data-reveal="up blur" data-reveal-split="words" data-reveal-reduced="fade" style="height:100px">Calm split words</p>'
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const element = page.locator('#sf')
  const first = element.locator('[data-reveal-segment]').first()
  await expect(element).toHaveAttribute('data-reveal-state', 'pending')
  expect(await opacity(page, '#sf')).toBe('1')
  expect(await opacity(page, '#sf [data-reveal-segment]')).toBe('0')
  expect(await first.evaluate(node => getComputedStyle(node).translate)).toBe('none')
  expect(await first.evaluate(node => getComputedStyle(node).filter)).toBe('none')

  await element.scrollIntoViewIfNeeded()
  await expect(element).toHaveAttribute('data-reveal-state', 'revealed')
  await expect(first).toHaveCSS('opacity', '1')
})

test('split text keeps underline and line-through, and caps a long cascade', async ({
  load,
  page,
}) => {
  const long = Array.from({ length: 61 }, (_, i) => `w${i}`).join(' ')
  await load(
    below(
      `<p id="dec" data-reveal="fade" data-reveal-split="words" style="height:100px">a <u>under</u> <del>gone</del></p><p id="long" data-reveal="fade" data-reveal-split="words">${long}</p>`
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const segments = page.locator('#dec [data-reveal-segment]')
  await expect(segments).toHaveCount(3) // the split waits for the observer
  const lines = await segments.evaluateAll(items =>
    items.map(item => getComputedStyle(item).textDecorationLine)
  )
  expect(lines).toEqual(['none', 'underline', 'line-through'])

  await page.locator('#long').scrollIntoViewIfNeeded()
  await expect(page.locator('#long')).not.toHaveAttribute('data-reveal-state', 'pending')
  const delay = await page
    .locator('#long [data-reveal-segment]')
    .last()
    .evaluate(node => parseFloat(getComputedStyle(node).transitionDelay) * 1000)
  // 60 steps of 50ms would be 3000ms; the default cap is 800ms.
  expect(delay).toBeGreaterThan(700)
  expect(delay).toBeLessThanOrEqual(800.5)
})

type Controlled = { Reveal: { controller: { hide: () => unknown; show: () => unknown } } }

test('hide().show() replays the transition of an element in view', async ({ load, page }) => {
  await load(
    '<div id="top" data-reveal data-reveal-duration="1500" style="height:100px">Top</div>',
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const top = page.locator('#top')
  await expect(top).toHaveAttribute('data-reveal-state', 'revealed')

  await page.evaluate(() => {
    const { controller } = (window as unknown as Controlled).Reveal
    controller.hide()
    controller.show()
  })
  await expect(top).toHaveAttribute('data-reveal-state', 'revealing')
  // Nothing read the hidden style in between: only the flush makes it start from 0.
  expect(Number(await opacity(page, '#top'))).toBeLessThan(1)
  await expect(top).toHaveAttribute('data-reveal-state', 'revealed')
  expect(await opacity(page, '#top')).toBe('1')
})

test('hide() stays hidden in view; leaving and entering again reveals', async ({ load, page }) => {
  await load(
    below('<div id="card" data-reveal data-reveal-duration="100" style="height:100px">Card</div>'),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  const card = page.locator('#card')
  await expect(card).toHaveAttribute('data-reveal-state', 'pending')

  await card.scrollIntoViewIfNeeded()
  await expect(card).toHaveAttribute('data-reveal-state', 'revealed')

  await page.evaluate(() => (window as unknown as Controlled).Reveal.controller.hide())
  await expect(card).toHaveAttribute('data-reveal-state', 'pending')
  // Still in view: a few frames later it is still hidden.
  await page.evaluate(
    () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
  )
  await expect(card).toHaveAttribute('data-reveal-state', 'pending')
  expect(await opacity(page, '#card')).toBe('0')

  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(card).toHaveAttribute('data-reveal-state', 'pending')
  await card.scrollIntoViewIfNeeded()
  await expect(card).toHaveAttribute('data-reveal-state', 'revealed')
  await expect.poll(() => opacity(page, '#card')).toBe('1')
})

test('a custom effect written in CSS works and fades without any', async ({ load, page }) => {
  await load(
    below(
      '<div id="tilt" data-reveal="tilt" data-reveal-duration="100" style="height:100px">Tilt</div><div id="bare" data-reveal="nothing" data-reveal-duration="100" style="height:100px">Bare</div>'
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  await page.addStyleTag({
    content: "[data-reveal~='tilt'][data-reveal-state='pending'] { rotate: 8deg }",
  })
  const tilt = page.locator('#tilt')
  await expect(tilt).toHaveAttribute('data-reveal-state', 'pending')
  await expect(tilt).toHaveAttribute('data-reveal', 'tilt')
  await expect(tilt).toHaveCSS('rotate', '8deg')
  await expect(tilt).toHaveCSS('opacity', '0')
  await expect(page.locator('#bare')).toHaveCSS('opacity', '0')
  await expect(page.locator('#bare')).toHaveCSS('translate', /^(none|0px)/)

  await tilt.scrollIntoViewIfNeeded()
  await expect(tilt).toHaveAttribute('data-reveal-state', 'revealed')
  await expect(tilt).toHaveCSS('opacity', '1')
  await expect(tilt).toHaveCSS('rotate', 'none')
})

test('Reveal.show() reveals everything off screen with the transition', async ({ load, page }) => {
  await load(
    below(
      '<div class="far" data-reveal data-reveal-duration="100" style="height:100px">A</div><div class="far" data-reveal data-reveal-duration="100" style="height:100px">B</div>'
    ),
    'reveal'
  )
  await page.addStyleTag({ path: css })
  await expect(page.locator('.far[data-reveal-state="pending"]')).toHaveCount(2)

  await page.evaluate(() => (window as unknown as { Reveal: { show: () => void } }).Reveal.show())
  await expect(page.locator('.far[data-reveal-state="revealed"]')).toHaveCount(2)
  await expect(page.locator('.far').first()).toHaveCSS('opacity', '1')
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})
