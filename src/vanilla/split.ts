import { type RevealSplit } from '../core/reveal.js'

/**
 * Only plain inline formatting and `br` may appear inside a split element:
 * links, buttons, images, nested blocks and the like make it a whole.
 */
const INLINE = /^(EM|STRONG|SPAN|B|I|U|S|SMALL|SUP|SUB|MARK|CODE|DEL|INS|CITE|Q|BR)$/

/** Focusable spans, another reveal, or another language inside: a whole as well. */
const UNSAFE = '[tabindex], [contenteditable], [data-reveal], [lang]'

/** Past this many characters, `chars` splits into words: thousands of boxes cost more than they show. */
const MAX_CHARS = 400

/** Scripts whose letters join: cutting them apart breaks their shapes. A word stays whole. */
const JOINING = /[\p{sc=Arab}\p{sc=Syrc}\p{sc=Nkoo}\p{sc=Mong}\p{sc=Adlm}]/u

const HIDDEN =
  'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;user-select:none'

type Segmenter = { segment: (text: string) => Iterable<{ segment: string; isWordLike?: boolean }> }

const segmenter = (granularity: 'word' | 'grapheme', lang: string): Segmenter | null => {
  const Ctor = (Intl as unknown as { Segmenter?: new (...args: unknown[]) => Segmenter }).Segmenter
  if (!Ctor) return null
  try {
    return new Ctor(lang || undefined, { granularity })
  } catch {
    return new Ctor(undefined, { granularity }) // an invalid `lang`
  }
}

/**
 * Words and whitespace. Punctuation attaches to the word before it (or after
 * it, when it opens one). `state`: 0 after whitespace, 1 punctuation only, 2 a word.
 */
const tokenize = (text: string, words: Segmenter): string[] => {
  const tokens: string[] = []
  let state = 0
  for (const { segment, isWordLike } of words.segment(text)) {
    if (/^\s+$/.test(segment)) {
      tokens.push(segment)
      state = 0
    } else if (state && (!isWordLike || state < 2)) {
      tokens[tokens.length - 1] += segment
      if (isWordLike) state = 2
    } else {
      tokens.push(segment)
      state = isWordLike ? 2 : 1
    }
  }
  return tokens
}

const make = (tag: string, attribute: string) => {
  const node = document.createElement(tag)
  node.setAttribute(attribute, '')
  return node
}

export interface SplitResult {
  /** `chars` falls back to `words` for long text. */
  mode: RevealSplit
  /** Number of animated segments. */
  count: number
  /** The segment that finishes last. */
  last: Element
  /** Puts the original children back and removes everything the split added. Never throws. */
  restore: () => void
}

/**
 * Wrap each word or character of `element` in a segment. The visual copy is
 * hidden from assistive tech; a visually hidden sibling carries the original
 * text. Decides before touching anything: returns `null` unless the element
 * holds text and nothing but plain inline formatting and `br`, with no
 * focusable spans, nested `[data-reveal]` or `[lang]`, and `Intl.Segmenter`
 * exists.
 */
export const splitText = (element: HTMLElement, wanted: RevealSplit): SplitResult | null => {
  const lang = element.closest('[lang]')?.getAttribute('lang') ?? ''
  const words = segmenter('word', lang)
  if (
    !words ||
    !element.textContent?.trim() ||
    element.querySelector(UNSAFE) ||
    Array.from(element.querySelectorAll('*')).some(node => !INLINE.test(node.tagName))
  )
    return null

  const mode = wanted === 'chars' && element.textContent.length <= MAX_CHARS ? 'chars' : 'words'
  const graphemes = mode === 'chars' ? segmenter('grapheme', lang) : null

  // Collect the text nodes and the copy for assistive tech before changing anything.
  const nodes: Text[] = []
  let copy = ''
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_ALL)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      nodes.push(node as Text)
      copy += (node as Text).data
    } else if (node.nodeName === 'BR') copy += ' '
  }

  const visual = make('span', 'data-reveal-split-visual')
  visual.setAttribute('aria-hidden', 'true')
  const text = make('span', 'data-reveal-split-text')
  text.style.cssText = HIDDEN
  text.textContent = copy
  while (element.firstChild) visual.appendChild(element.firstChild)
  element.append(visual, text)

  const replaced: Array<{ node: Text; parts: ChildNode[] }> = []
  let count = 0
  let last = null as Element | null

  const segment = (content: string) => {
    const node = make('span', 'data-reveal-segment')
    node.style.setProperty('--reveal-index', String(count++))
    node.textContent = content
    last = node
    return node
  }

  for (const node of nodes) {
    if (!node.data.trim()) continue
    const parts: ChildNode[] = tokenize(node.data, words).map(token => {
      if (/^\s/.test(token)) return document.createTextNode(token)
      if (!graphemes || JOINING.test(token)) return segment(token)
      const word = make('span', 'data-reveal-word')
      for (const piece of graphemes.segment(token)) word.appendChild(segment(piece.segment))
      return word
    })
    node.replaceWith(...parts)
    replaced.push({ node, parts })
  }

  return {
    mode,
    count,
    last: last!,
    restore: () => {
      try {
        // If the content was replaced after the split (innerHTML, a framework
        // render), the new content is not ours: leave it alone.
        if (visual.parentNode === element) {
          replaced.forEach(({ node, parts }) => {
            parts[0]!.replaceWith(node)
            parts.slice(1).forEach(part => part.remove())
          })
          visual.replaceWith(...Array.from(visual.childNodes))
        }
        text.remove()
      } catch {
        // Nothing sensible left to restore.
      }
    },
  }
}
