// Copyable files load the published browser bundle and stylesheet
// (window.Reveal starts on its own); the previews in examples/*.astro import
// the package itself.
export default [
  {
    id: 'cascade',
    tab: 'Cascade',
    title: 'Cascade a grid as it scrolls in',
    description:
      'data-reveal-stagger on the container delays each item that enters with the others, in document order. Items already in view on load are never hidden.',
    files: {
      html: `<div id="page" tabindex="0" role="region" aria-label="Scrollable page">
  <p class="spacer">Scroll down</p>
  <ul class="grid" data-reveal-stagger="90">
    <li data-reveal>Fast</li>
    <li data-reveal>Typed</li>
    <li data-reveal>Tiny</li>
    <li data-reveal>Accessible</li>
    <li data-reveal>Printable</li>
    <li data-reveal>Framework-free</li>
  </ul>
</div>`,
      css: `#page { height: 16rem; overflow-y: auto; padding: 1rem; border: 1px solid #ccc; }
.spacer { min-height: 24rem; margin: 0; }
.grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr)); gap: 0.75rem; }
.grid li { padding: 1.25rem; border: 1px solid #ccc; }`,
      js: `// The box scrolls instead of the page, so pass it as the root.
// Called before the DOM is ready, this replaces the automatic start.
Reveal.auto({ root: document.querySelector('#page') })`,
      esm: `import { autoReveal } from '@samline/reveal'
import '@samline/reveal/style.css'

// The box scrolls instead of the page, so pass it as the root.
autoReveal({ root: document.querySelector('#page') })`,
    },
  },
  {
    id: 'effects',
    tab: 'Effects',
    title: 'Every effect, replayed on each entry',
    description:
      'The value of data-reveal picks the effect. data-reveal-repeat hides an element again when it leaves, so it plays every time it comes back.',
    files: {
      html: `<div id="page" tabindex="0" role="region" aria-label="Scrollable page">
  <p class="spacer">Scroll down, then back up</p>
  <div class="item" data-reveal="up" data-reveal-repeat>up</div>
  <div class="item" data-reveal="down" data-reveal-repeat>down</div>
  <div class="item" data-reveal="left" data-reveal-repeat>left</div>
  <div class="item" data-reveal="right" data-reveal-repeat>right</div>
  <div class="item" data-reveal="fade" data-reveal-repeat>fade</div>
  <div class="item" data-reveal="zoom" data-reveal-repeat>zoom</div>
  <div class="item" data-reveal="blur" data-reveal-repeat data-reveal-duration="900">blur, 900ms</div>
  <div class="item" data-reveal="rotate" data-reveal-repeat>rotate</div>
  <div class="item" data-reveal="wipe-up" data-reveal-repeat>wipe-up</div>
  <div class="item" data-reveal="wipe-down" data-reveal-repeat>wipe-down</div>
  <div class="item" data-reveal="wipe-left" data-reveal-repeat>wipe-left</div>
  <div class="item" data-reveal="wipe-right" data-reveal-repeat>wipe-right</div>
</div>`,
      css: `#page { height: 16rem; overflow-y: auto; display: grid; gap: 0.75rem; padding: 1rem; border: 1px solid #ccc; }
.spacer { min-height: 24rem; margin: 0; }
.item { padding: 1.25rem; border: 1px solid #ccc; --reveal-distance: 1.5rem; }`,
      js: `Reveal.auto({ root: document.querySelector('#page') })`,
      esm: `import { autoReveal } from '@samline/reveal'
import '@samline/reveal/style.css'

autoReveal({ root: document.querySelector('#page') })`,
    },
  },
  {
    id: 'compose',
    tab: 'Compose',
    title: 'Combine effects and pick an easing',
    description:
      'Separate effects with spaces to combine them: data-reveal="up blur". data-reveal-easing picks a preset (smooth, snappy, spring, bounce). Use 800 to 1000 ms for spring and bounce.',
    files: {
      html: `<div id="page" tabindex="0" role="region" aria-label="Scrollable page">
  <p class="spacer">Scroll down, then back up</p>
  <div class="row">
    <div class="item" data-reveal="up blur" data-reveal-repeat>up blur</div>
    <div class="item" data-reveal="zoom fade" data-reveal-repeat>zoom fade</div>
    <div class="item" data-reveal="left rotate" data-reveal-repeat>left rotate</div>
    <div class="item" data-reveal="wipe-up fade" data-reveal-repeat>wipe-up fade</div>
  </div>
  <div class="row">
    <div class="item" data-reveal="up" data-reveal-easing="smooth" data-reveal-repeat data-reveal-duration="900">smooth</div>
    <div class="item" data-reveal="up" data-reveal-easing="snappy" data-reveal-repeat data-reveal-duration="900">snappy</div>
    <div class="item" data-reveal="up" data-reveal-easing="spring" data-reveal-repeat data-reveal-duration="900">spring</div>
    <div class="item" data-reveal="up" data-reveal-easing="bounce" data-reveal-repeat data-reveal-duration="900">bounce</div>
  </div>
</div>`,
      css: `#page { height: 16rem; overflow-y: auto; display: grid; gap: 0.75rem; padding: 1rem; border: 1px solid #ccc; }
.spacer { min-height: 24rem; margin: 0; }
.row { display: grid; grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr)); gap: 0.75rem; }
.item { padding: 1.25rem; border: 1px solid #ccc; --reveal-distance: 1.5rem; }`,
      js: `Reveal.auto({ root: document.querySelector('#page') })`,
      esm: `import { autoReveal } from '@samline/reveal'
import '@samline/reveal/style.css'

autoReveal({ root: document.querySelector('#page') })`,
    },
  },
  {
    id: 'events',
    tab: 'Events',
    title: 'Count reveals with lifecycle events',
    description:
      'reveal:show, reveal:end and reveal:hide bubble from the element, so one listener on document sees them all. detail.animated is false for elements shown without a transition.',
    files: {
      html: `<p id="status" role="status">Revealed 0 of 6</p>
<div id="page" tabindex="0" role="region" aria-label="Scrollable page">
  <p class="spacer">Scroll down</p>
  <div class="item" data-reveal>One</div>
  <div class="item" data-reveal>Two</div>
  <div class="item" data-reveal>Three</div>
  <div class="item" data-reveal>Four</div>
  <div class="item" data-reveal>Five</div>
  <div class="item" data-reveal>Six</div>
</div>
<button id="reset" type="button">
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
  Reset
</button>`,
      css: `#page { height: 16rem; overflow-y: auto; display: grid; gap: 0.75rem; padding: 1rem; border: 1px solid #ccc; }
.spacer { min-height: 24rem; margin: 0; }
.item { padding: 1.25rem; border: 1px solid #ccc; }
#reset { display: inline-flex; align-items: center; gap: 0.5rem; margin-top: 0.75rem; }`,
      js: `const page = document.querySelector('#page')
const status = document.querySelector('#status')
const total = page.querySelectorAll('[data-reveal]').length
let revealed = 0

const render = () => { status.textContent = 'Revealed ' + revealed + ' of ' + total }

// Events bubble, so one listener on document sees every element.
document.addEventListener('reveal:end', () => {
  revealed += 1
  render()
})

document.querySelector('#reset').addEventListener('click', () => {
  revealed = 0
  render()
  page.scrollTop = 0
  Reveal.auto({ root: page })
})

Reveal.auto({ root: page })`,
      esm: `import { autoReveal } from '@samline/reveal'
import '@samline/reveal/style.css'

const page = document.querySelector('#page')
const status = document.querySelector('#status')
const total = page.querySelectorAll('[data-reveal]').length
let revealed = 0
let controller = autoReveal({ root: page })

const render = () => { status.textContent = 'Revealed ' + revealed + ' of ' + total }

// Events bubble, so one listener on document sees every element.
document.addEventListener('reveal:end', () => {
  revealed += 1
  render()
})

document.querySelector('#reset').addEventListener('click', () => {
  revealed = 0
  render()
  page.scrollTop = 0
  controller.destroy()
  controller = autoReveal({ root: page })
})`,
    },
  },
  {
    id: 'conditions',
    tab: 'Conditions',
    title: 'Per-element conditions',
    description:
      'data-reveal-media only animates while a media query matches, data-reveal-threshold waits for more of the element, and data-reveal-reduced="fade" keeps only a fade, instead of nothing, for visitors who prefer reduced motion.',
    files: {
      html: `<div id="page" tabindex="0" role="region" aria-label="Scrollable page">
  <p class="spacer">Scroll down</p>
  <div class="item" data-reveal="left" data-reveal-media="(min-width: 40rem)">Animates from 40rem wide, shown as is below</div>
  <div class="item tall" data-reveal="up" data-reveal-threshold="0.6">Waits until 60% is visible</div>
  <div class="item" data-reveal="up blur" data-reveal-reduced="fade">Slides and blurs in; only fades under reduced motion</div>
</div>`,
      css: `#page { height: 16rem; overflow-y: auto; display: grid; gap: 0.75rem; padding: 1rem; border: 1px solid #ccc; }
.spacer { min-height: 24rem; margin: 0; }
.item { padding: 1.25rem; border: 1px solid #ccc; }
.tall { min-height: 8rem; }`,
      js: `Reveal.auto({ root: document.querySelector('#page') })`,
      esm: `import { autoReveal } from '@samline/reveal'
import '@samline/reveal/style.css'

autoReveal({ root: document.querySelector('#page') })`,
    },
  },
  {
    id: 'scrub',
    tab: 'Scrub',
    title: 'Follow the scroll position with CSS only',
    description:
      'data-reveal-scrub ties the effect to the scroll position with a scroll-driven animation, no JavaScript involved. Browsers without animation-timeline show the content as is.',
    files: {
      html: `<div id="page" tabindex="0" role="region" aria-label="Scrollable page">
  <p class="spacer">Scroll slowly</p>
  <div class="item" data-reveal="zoom" data-reveal-scrub>zoom</div>
  <div class="item" data-reveal="left" data-reveal-scrub>left</div>
  <div class="item" data-reveal="blur" data-reveal-scrub>blur</div>
  <p class="spacer"></p>
</div>
<p id="support"></p>`,
      css: `#page { height: 16rem; overflow-y: auto; display: grid; gap: 0.75rem; padding: 1rem; border: 1px solid #ccc; }
.spacer { min-height: 24rem; margin: 0; }
.item { padding: 1.25rem; border: 1px solid #ccc; --reveal-range: entry 0% cover 40%; }`,
      js: `document.querySelector('#support').textContent = CSS.supports('(animation-timeline: view()) and (animation-range: entry)')
  ? 'Scroll-driven animations are supported here.'
  : 'This browser has no scroll-driven animations, so the content stays visible.'`,
      esm: `import { autoReveal } from '@samline/reveal'
import '@samline/reveal/style.css'

document.querySelector('#support').textContent = CSS.supports('(animation-timeline: view()) and (animation-range: entry)')
  ? 'Scroll-driven animations are supported here.'
  : 'This browser has no scroll-driven animations, so the content stays visible.'`,
    },
  },
]
