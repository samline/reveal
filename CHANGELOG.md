# Changelog

All notable changes to this package. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/).

## [1.2.0] - 2026-12-03

### Added

- Cascade patterns on the `data-reveal-stagger` container: `data-reveal-stagger-from` (`start`, `end`, `center`, `edges`, `random`), `data-reveal-stagger-grid` (rows and columns measured from the layout), `data-reveal-stagger-ease` (`linear`, `out`) and `data-reveal-stagger-max`, with the `staggerFrom`, `staggerGrid`, `staggerEase` and `staggerMax` options.
- Split text: `data-reveal-split="words"` or `"chars"` and the `split` option animate the text piece by piece with the element's effect, with `data-reveal-split-stagger`, `data-reveal-split-max`, `--reveal-split-stagger` and `--reveal-index`. Screen readers read a visually hidden copy; only plain inline text is split, and anything else inside is revealed as a whole.
- `REVEAL_STAGGER_FROM`, `REVEAL_STAGGER_EASE`, `REVEAL_SPLIT` and their types.
- Examples: Stagger and Split text.

Existing markup behaves exactly as before: the new attributes and options are opt-in.

### Changed

- Size budgets raised to 5800 B (`index.js`) and 5900 B (`reveal.global.js`) gzip, from 3800 and 3900, for cascade patterns and split text.

## [1.1.0] - 2026-12-02

### Added

- Effect composition: `data-reveal` and the `effect` option accept space-separated effects (`up blur`, `zoom fade`). One direction and one wipe at most.
- Effects `rotate` (`--reveal-rotate`) and `wipe-up`, `wipe-down`, `wipe-left`, `wipe-right` (clip-path wipes; add `fade` to also fade). They work in scrub mode too.
- Easing presets `smooth`, `snappy`, `spring` and `bounce` through `data-reveal-easing` and the `easing` option, which also accepts any CSS timing function. `REVEAL_EASINGS`, the `RevealEasing` type and `Reveal.easings`.
- `data-reveal-threshold` and `data-reveal-margin` override `threshold` and `rootMargin` per element.
- `data-reveal-media` and the `media` option: elements are shown as is while the media query does not match, and pending elements are shown when it stops matching.
- `data-reveal-reduced="fade"` and the `reducedMotion: 'fade'` option: with reduced motion, elements still hide and reveal, but only opacity transitions.
- Lifecycle events `reveal:show`, `reveal:end` and `reveal:hide` (bubbling, `detail.animated`), `EVENT_PREFIX`, and the `onRevealed` option.
- Examples: Compose, Events and Conditions, and rotate and wipes in Effects.

### Fixed

- Showing hidden elements when reduced motion turns on now calls `onReveal` for each of them, like every other reveal.

### Changed

- Elements with an unknown `data-reveal` value that the script skips (such as `data-reveal-scrub` ones) no longer slide up by default in CSS: only an empty value or `up` does.
- The stylesheet selects effects with `[data-reveal~='…']` and keeps each property family independent; the size budgets grew to 3800 and 3900 bytes gzip.

## [1.0.4] - 2026-12-02

### Changed

- Bundle `@samline/is-visible` 1.1.2 for visibility-triggered reveals.

## [1.0.3] - 2026-11-27

### Fixed

- Scrub mode in `style.css` now also requires `animation-range` support, so browsers that implement `animation-timeline` without `animation-range` keep the element visible instead of scrubbing the whole timeline. The documented `CSS.supports` check includes it too.

## [1.0.2] - 2026-11-17

### Fixed

- `repeat` with `stagger`: an element revealed on its own after leaving the viewport no longer keeps the cascade delay it got in an earlier batch.

### Changed

- Internal: the DOM controller moved from `src/core` to `src/vanilla`; `src/core` keeps the DOM-free types, constants and helpers. Public entries are unchanged.


## [1.0.1] - 2026-11-17

### Changed

- The scroll-driven scrub animation in `style.css` is named `reveal-scrub` instead of `samline-reveal-scrub`, like the `--reveal-*` custom properties. Only CSS that referenced the old keyframes name by hand needs the new one.
- The package moved from the `samline/utils` monorepo to its own repository, [samline/reveal](https://github.com/samline/reveal). Homepage, repository and documentation links point to the package's own site.

## [1.0.0] - 2026-11-13

### Added

- First release: `reveal` and `autoReveal` reveal elements as they scroll into view with seven CSS effects (`up`, `down`, `left`, `right`, `fade`, `zoom`, `blur`), cascades per `data-reveal-stagger` container, `repeat`, per-element duration, delay and distance, and a CSS-only scrub mode on `animation-timeline: view()`. Content in view on load is never hidden; without JavaScript, with reduced motion or when printing, everything stays visible. ESM, CommonJS, `style.css` and a browser global (`window.Reveal`) that starts on its own.
