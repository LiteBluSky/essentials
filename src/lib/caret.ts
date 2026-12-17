// Where the caret is in a text field (the browser doesn't say).

// Copied onto the hidden mirror that measures where the caret is.
const MIRROR_STYLES = [
  'direction',
  'boxSizing',
  'width',
  'height',
  'overflowX',
  'overflowY',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'lineHeight',
  'fontFamily',
  'textAlign',
  'textTransform',
  'textIndent',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
] as const

/** The caret's position inside the field (from its border box, ignoring
 * scrolling) and the line height, measured with a hidden copy of it. */
export function caretCoords(
  el: HTMLTextAreaElement | HTMLInputElement,
  index: number,
) {
  const computed = getComputedStyle(el)
  const mirror = document.createElement('div')
  const style = mirror.style as unknown as Record<string, string>
  const source = computed as unknown as Record<string, string>
  for (const name of MIRROR_STYLES) style[name] = source[name]
  const isInput = el instanceof HTMLInputElement
  Object.assign(mirror.style, {
    position: 'absolute',
    visibility: 'hidden',
    top: '0',
    left: '-9999px',
    overflow: 'hidden',
    whiteSpace: isInput ? 'pre' : 'pre-wrap',
    overflowWrap: 'break-word',
  })
  mirror.textContent = el.value.slice(0, index)
  const marker = document.createElement('span')
  marker.textContent = el.value.slice(index) || '.'
  mirror.appendChild(marker)
  document.body.appendChild(mirror)
  const lineHeight =
    parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.4
  const coords = {
    top: marker.offsetTop + parseFloat(computed.borderTopWidth),
    left: marker.offsetLeft + parseFloat(computed.borderLeftWidth),
    height: lineHeight,
  }
  mirror.remove()
  return coords
}

/** Scrolls a text area just enough to show its caret, with a line to spare
 * under it (after it got smaller: the phone's keyboard came up). */
export function revealCaret(el: HTMLTextAreaElement) {
  const { top, height } = caretCoords(el, el.selectionEnd)
  const below = top + 2 * height - el.clientHeight
  if (el.scrollTop < below) el.scrollTop = below
  else if (el.scrollTop > top) el.scrollTop = top
}
