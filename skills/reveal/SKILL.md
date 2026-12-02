---
name: reveal
description: Use @samline/reveal to reveal elements as they scroll into view with combinable CSS effects, easing presets, cascades, repeat, lifecycle events or a CSS-only scrub mode, in vanilla JS, any framework or plain HTML, without hiding content already on screen.
package-version: '1.0.4'
---

# @samline/reveal

Build against the installed version; this skill describes 1.0.4.

- **Install:** `npm install @samline/reveal`, then load `@samline/reveal/style.css` once. Plain HTML: load `https://cdn.jsdelivr.net/npm/@samline/reveal@1.0.4/dist/style.css` and `https://cdn.jsdelivr.net/npm/@samline/reveal@1.0.4/dist/browser/reveal.global.js`; it reveals every `[data-reveal]` on its own (`data-manual` on the script tag, then `Reveal.auto(options)`, to pass options).
- **Markup first:** `data-reveal` (empty = `up`, or `down`, `left`, `right`, `fade`, `zoom`, `blur`, `rotate`, `wipe-up`, `wipe-down`, `wipe-left`, `wipe-right`; combine with spaces, such as `up blur` or `wipe-up fade`, one direction and one wipe at most; a wipe alone does not fade), `data-reveal-duration`, `data-reveal-delay` (ms), `data-reveal-distance` (CSS length), `data-reveal-easing` (`smooth`, `snappy`, `spring`, `bounce`, or a CSS timing function; give spring and bounce 800 to 1000 ms), `data-reveal-threshold` (0 to 1) and `data-reveal-margin` (rootMargin) per element, `data-reveal-media="(min-width: 40rem)"` (shown as is, never hidden, while it does not match), `data-reveal-reduced="fade"` (under reduced motion still hide and reveal, only opacity transitions; default `show`), `data-reveal-repeat`, `data-reveal-stagger="80"` on a container, `data-reveal-scrub` for a CSS-only scroll-linked effect. Attributes win over options.
- **Script:** `autoReveal(options)` for a whole page (also picks up elements added later; returns `{ refresh, destroy }`), or `const stop = reveal(target, { effect, duration, delay, distance, easing, media, reducedMotion, stagger, repeat, root, rootMargin, threshold, onReveal, onRevealed, onHide })`. Call `stop()` on unmount.
- **Semantics:** only elements below the fold on load are hidden (`data-reveal-state="pending"`), then `revealing` and `revealed`. In-view content never flashes. Reduced motion, print and no-JS keep everything visible.
- **Events:** bubbling `reveal:show` (with `onReveal`), `reveal:end` (when `revealed`, with `onRevealed`) and `reveal:hide` (with `onHide`), `detail.animated` is `false` for elements shown without a transition. `EVENT_PREFIX` is `'reveal:'`; `REVEAL_EASINGS` and `Reveal.easings` list the presets. Nothing fires after the cleanup.
- **Styling:** theme with `--reveal-duration`, `--reveal-delay`, `--reveal-easing`, `--reveal-distance`, `--reveal-scale`, `--reveal-blur`, `--reveal-rotate`, `--reveal-range`. Custom starting points: style `[data-reveal-state='pending']`; rules use `:where()` so yours win. Effects use `translate`/`scale`/`rotate`/`filter` (and `clip-path` only on wipes while pending or revealing), not `transform`.
- **Do not** hide `[data-reveal]` elements in your own CSS before the script runs, add your own IntersectionObserver for the same elements, or call `reveal` on elements `autoReveal` already handles.
