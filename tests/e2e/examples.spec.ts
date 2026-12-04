// The website shows each example twice: a live preview and copyable files
// (site/examples.ts) that load the browser bundle. These tests run the copyable
// files against the built bundle, so the code people copy keeps working.
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import revealExamples from '../../site/examples'

const bundle = (pkg: string) =>
  fileURLToPath(new URL(`../../dist/browser/${pkg}.global.js`, import.meta.url))

type Example = { id: string; files: { html: string; css?: string; js: string } }

const open = async (page: import('@playwright/test').Page, pkg: string, example: Example) => {
  await page.setContent(
    `<!doctype html><html><head><style>${example.files.css ?? ''}</style></head><body><main>${example.files.html}</main></body></html>`
  )
  await page.addScriptTag({ path: bundle(pkg) })
  await page.addScriptTag({ content: example.files.js })
}

const find = <T extends Example>(list: readonly T[], id: string) =>
  list.find(item => item.id === id)!

test.describe('reveal copyable examples', () => {
  // Like the copied index.html: the stylesheet in the head and the bundle,
  // then the example script, at the end of the body while the page parses.
  const openDocument = async (page: import('@playwright/test').Page, example: Example) => {
    const css = readFileSync(
      fileURLToPath(new URL('../../dist/style.css', import.meta.url)),
      'utf8'
    )
    const script = readFileSync(bundle('reveal'), 'utf8')
    await page.setContent(
      `<!doctype html><html><head><style>${css}</style><style>${example.files.css ?? ''}</style></head><body><main>${example.files.html}</main><script>${script}</script><script>${example.files.js}</script></body></html>`
    )
  }
  const scrollBox = (page: import('@playwright/test').Page, top: number) =>
    page.locator('#page').evaluate((box, y) => box.scrollTo(0, y), top)

  // Scroll in steps so every item enters the viewport on the way down.
  const scrollThrough = (page: import('@playwright/test').Page) =>
    page.locator('#page').evaluate(async box => {
      for (let y = 0; y <= box.scrollHeight; y += 80) {
        box.scrollTo(0, y)
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }
    })

  test('the grid waits below the fold, then cascades in document order', async ({ page }) => {
    await openDocument(page, find(revealExamples, 'cascade'))
    const items = page.locator('.grid li')
    await expect(items.first()).toHaveAttribute('data-reveal-state', 'pending')

    await scrollBox(page, 10_000)
    await expect(items.last()).toHaveAttribute('data-reveal-state', 'revealed')
    const delays = await items.evaluateAll(list =>
      list.map(item => (item as HTMLElement).style.getPropertyValue('--reveal-delay'))
    )
    expect(delays.slice(0, 3)).toEqual(['', '90ms', '180ms'])
  })

  test('repeat effects hide when scrolled away and play again on return', async ({ page }) => {
    await openDocument(page, find(revealExamples, 'effects'))
    const blur = page.locator('[data-reveal="wipe-right"]')
    await expect(blur).toHaveAttribute('data-reveal-state', 'pending')

    await scrollBox(page, 10_000)
    await expect(blur).toHaveAttribute('data-reveal-state', 'revealed')
    await scrollBox(page, 0)
    await expect(blur).toHaveAttribute('data-reveal-state', 'pending')
    await scrollBox(page, 10_000)
    await expect(blur).not.toHaveAttribute('data-reveal-state', 'pending')
  })

  test('stagger: the grid cascades from the center and the controls restart it', async ({
    page,
  }) => {
    await openDocument(page, find(revealExamples, 'stagger'))
    const tiles = page.locator('#tiles li')
    await expect(tiles.first()).toHaveAttribute('data-reveal-state', 'pending')

    await scrollBox(page, 10_000)
    await expect(tiles.last()).not.toHaveAttribute('data-reveal-state', 'pending')
    const delays = () =>
      tiles.evaluateAll(list =>
        list.map(
          item => parseFloat((item as HTMLElement).style.getPropertyValue('--reveal-delay')) || 0
        )
      )
    const centered = await delays()
    // 4 x 3 grid from the center: the middle tiles lead, the corners come last.
    expect(Math.min(...centered)).toBe(0)
    expect(Math.min(centered[5]!, centered[6]!)).toBeLessThan(centered[0]!)
    expect(centered[0]).toBe(Math.max(...centered))

    await page.locator('#from').selectOption('start')
    await expect(tiles.first()).toHaveAttribute('data-reveal-state', 'pending')
    await scrollBox(page, 10_000)
    await expect(tiles.last()).not.toHaveAttribute('data-reveal-state', 'pending')
    const started = await delays()
    expect(started[0]).toBe(0)
    expect(started[11]).toBe(Math.max(...started))
  })

  test('split: segments wait below the fold, reveal in order and keep the text for screen readers', async ({
    page,
  }) => {
    await openDocument(page, find(revealExamples, 'split'))
    const headline = page.locator('h2[data-reveal-split]')
    await expect(headline).toHaveAttribute('data-reveal-state', 'pending')
    const first = headline.locator('[data-reveal-segment]').first()
    expect(await first.evaluate(node => getComputedStyle(node).opacity)).toBe('0')
    expect(await headline.evaluate(node => getComputedStyle(node).opacity)).toBe('1')
    await expect(headline.locator('[data-reveal-split-visual]')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
    await expect(headline.locator('[data-reveal-split-text]')).toHaveText(
      'Motion that respects the reader'
    )

    await scrollBox(page, 10_000)
    await expect(headline).toHaveAttribute('data-reveal-state', 'revealed')
    await expect.poll(() => first.evaluate(node => getComputedStyle(node).opacity)).toBe('1')

    const lines = page.locator('p[data-reveal-split]').last()
    await expect(lines.locator('[data-reveal-segment]')).toContainText(['é', '👍🏽'])
  })

  test('scrub runs on CSS alone and reports support', async ({ page }) => {
    await openDocument(page, find(revealExamples, 'scrub'))
    const supported = await page.evaluate(() =>
      CSS.supports('(animation-timeline: view()) and (animation-range: entry)')
    )
    await expect(page.locator('#support')).toHaveText(supported ? /are supported/ : /stays visible/)
    await expect(page.locator('[data-reveal-scrub]').first()).not.toHaveAttribute(
      'data-reveal-state',
      /.*/
    )
  })

  test('composed effects and easing presets wait below the fold', async ({ page }) => {
    await openDocument(page, find(revealExamples, 'compose'))
    const first = page.locator('[data-reveal="up blur"]')
    await expect(first).toHaveAttribute('data-reveal-state', 'pending')
    await expect(page.locator('[data-reveal-easing="spring"]')).toHaveAttribute(
      'data-reveal-state',
      'pending'
    )

    await scrollBox(page, 10_000)
    await expect(first).not.toHaveAttribute('data-reveal-state', 'pending')
  })

  test('the status counts reveal:end events and Reset starts over', async ({ page }) => {
    await openDocument(page, find(revealExamples, 'events'))
    await expect(page.locator('#status')).toHaveText('Revealed 0 of 6')

    await scrollThrough(page)
    await expect(page.locator('#status')).toHaveText('Revealed 6 of 6')

    await page.locator('#reset').click()
    await expect(page.locator('#status')).toHaveText('Revealed 0 of 6')
    await expect(page.locator('#page [data-reveal]').first()).toHaveAttribute(
      'data-reveal-state',
      'pending'
    )
  })

  test('conditions: the media example is shown as is when the query does not match', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 700 })
    await openDocument(page, find(revealExamples, 'conditions'))
    await expect(page.locator('[data-reveal-media]')).toHaveAttribute(
      'data-reveal-state',
      'revealed'
    )
    await expect(page.locator('[data-reveal-threshold]')).toHaveAttribute(
      'data-reveal-state',
      'pending'
    )
  })

  test('controls: Show reveals off screen, Hide puts everything back, Reset starts over', async ({
    page,
  }) => {
    await openDocument(page, find(revealExamples, 'controls'))
    const items = page.locator('#page .item')
    await expect(items.last()).toHaveAttribute('data-reveal-state', 'pending')

    await page.locator('#show').click()
    await expect(page.locator('#page [data-reveal-state="revealed"]')).toHaveCount(4)
    expect(await page.locator('#page').evaluate(box => box.scrollTop)).toBe(0)

    await page.locator('#hide').click()
    await expect(page.locator('#page [data-reveal-state="pending"]')).toHaveCount(4)

    await page.locator('#show').click()
    await expect(page.locator('#page [data-reveal-state="revealed"]')).toHaveCount(4)

    await page.locator('#reset').click()
    await expect(page.locator('#page [data-reveal-state="pending"]')).toHaveCount(4)
  })

  test('presets: named options apply and an effect of your own CSS stays', async ({ page }) => {
    await openDocument(page, find(revealExamples, 'presets'))
    const hero = page.locator('#page .item').first()
    await expect(hero).toHaveAttribute('data-reveal-state', 'pending')
    await expect(hero).toHaveAttribute('data-reveal', 'up blur')
    await expect(hero).toHaveCSS('filter', /blur/)
    const tilt = page.locator('[data-reveal="tilt"]')
    await expect(tilt).toHaveAttribute('data-reveal-state', 'pending')
    await expect(tilt).toHaveCSS('rotate', '8deg')
    await expect(page.locator('[data-reveal="zoom"]')).toHaveCount(2)

    await scrollBox(page, 10_000)
    await expect(tilt).toHaveAttribute('data-reveal-state', 'revealed')
    await expect(tilt).toHaveCSS('rotate', 'none')
  })
})
