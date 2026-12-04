/**
 * For a try: scroll the preview's box until `selector` (or the end) is in view.
 * Waits for Reveal to hide what is below first, so the entrance is seen.
 */
export const scrollBox = (root: HTMLElement, selector?: string) => {
  const box = root.querySelector<HTMLElement>('.box')!
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const target = selector && box.querySelector<HTMLElement>(selector)
      const top = target
        ? target.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 48
        : box.scrollHeight
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      box.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' })
    })
  )
}
