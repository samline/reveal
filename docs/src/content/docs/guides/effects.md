---
title: 'Effects and timing'
titleAccent: 'timing'
description: Tune the built-in @samline/reveal effects, write your own starting point in CSS, cascade groups and replay elements on every entry.
locale: en
sidebar:
  group: guides
  order: 2
---

## Tune an effect

Every effect starts from a hidden state and transitions to the element's normal style. Change how far, how long and how it eases with attributes or custom properties:

```html
<h2 data-reveal="left" data-reveal-distance="3rem" data-reveal-duration="900">Title</h2>
```

```css
.hero {
  --reveal-duration: 1s;
  --reveal-easing: cubic-bezier(0.16, 1, 0.3, 1);
  --reveal-scale: 0.8; /* zoom */
  --reveal-blur: 16px; /* blur */
}
```

## Combine effects

Separate effects with spaces. Each property family is independent, so the order does not matter:

```html
<h2 data-reveal="up blur">Slides up and sharpens</h2>
<img data-reveal="zoom fade" alt="" src="photo.jpg" />
<p data-reveal="left rotate">Slides in with a slight turn</p>
```

Use one direction (`up`, `down`, `left`, `right`) and one wipe at most; `up left` is not supported. `rotate` starts at `--reveal-rotate` (default `-3deg`).

## Wipes

`wipe-up`, `wipe-down`, `wipe-left` and `wipe-right` uncover the element with a `clip-path`. A wipe alone does not fade, so add `fade` for both:

```html
<figure data-reveal="wipe-up">Uncovered from the bottom</figure>
<figure data-reveal="wipe-left fade">Uncovered from the right, fading in</figure>
```

`clip-path` is only set on wipe elements while they are pending or revealing, so your own `clip-path` is untouched once they are revealed.

## Easing presets

`data-reveal-easing` (or the `easing` option) takes `smooth` (the default), `snappy`, `spring` or `bounce`. Springs and bounces need room to settle: use 800 to 1000 ms. Opacity and wipes keep a curve without overshoot, so they never flicker or re-cover.

```html
<li data-reveal data-reveal-easing="spring" data-reveal-duration="900">Springs in</li>
```

Any other value is a CSS timing function, set as `--reveal-easing`: `data-reveal-easing="cubic-bezier(0.7, 0, 0.3, 1)"`. Without JavaScript, the preset attributes still work in CSS.

## Your own starting point

Elements waiting to enter have `data-reveal-state="pending"`. Style that state to change where an effect starts. The stylesheet uses `:where()`, so your rule wins without `!important`:

```css
.card[data-reveal-state='pending'] {
  opacity: 0;
  translate: 0 2rem;
  scale: 0.9;
  filter: saturate(0);
}
```

During the reveal, the stylesheet transitions `opacity`, `translate`, `scale`, `rotate`, `filter` and `clip-path`. To animate other properties, add them while revealing:

```css
.card[data-reveal-state='pending'] {
  background-color: transparent;
}
.card[data-reveal-state='revealing'] {
  transition-property: opacity, translate, scale, rotate, filter, clip-path, background-color;
}
```

Effects use the individual `translate`, `scale`, `rotate` and `filter` properties, never `transform`, so an element's own `transform` keeps working.

## Cascades

Put `data-reveal-stagger` on a container to delay each element that enters together with the others, in document order:

```html
<ul data-reveal-stagger="80">
  <li data-reveal>First, no delay</li>
  <li data-reveal>Second, 80ms</li>
  <li data-reveal data-reveal-delay="100">Third, 100ms + 160ms</li>
</ul>
```

The cascade adds to each element's own delay. Elements that enter in different frames are not delayed, so content scrolled in one by one appears right away. Without a container, the `stagger` option cascades the elements of one call.

## Replay on every entry

`data-reveal-repeat` (or `repeat: true`) hides an element again when it leaves, and reveals it each time it comes back, from either direction. Elements above the viewport on load are hidden too, so they play on the way back up.

```js
reveal('.stat', {
  effect: 'zoom',
  repeat: true,
  onReveal: stat => stat.classList.add('is-counting'),
  onHide: stat => stat.classList.remove('is-counting'),
})
```

## Per-element conditions

`data-reveal-threshold` and `data-reveal-margin` override `threshold` and `rootMargin` for one element. `data-reveal-media="(min-width: 40rem)"` animates it only while the query matches; otherwise it is shown as is, and a pending element is shown when the query stops matching.

## When reveals start

By default a reveal starts 64px before the element enters (`rootMargin: '0px 0px 64px 0px'`), so it is moving by the time it is visible. To wait until part of it is in view, shrink the root or raise the threshold:

```js
autoReveal({ rootMargin: '0px 0px -10% 0px', threshold: 0.2 })
```

Inside a scroll container, pass it as `root`.
