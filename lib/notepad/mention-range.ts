/** Contenteditable helpers — insert @-mention chips at the cursor, not at document start. */

/** Range from the `@` character through the current caret (end). */
export function getMentionReplaceRange(
  editor: HTMLElement,
  caretHint?: Range | null,
): Range | null {
  const sel = window.getSelection()
  const endSource = caretHint ?? (sel?.rangeCount ? sel.getRangeAt(0) : null)
  if (!endSource || !editor.contains(endSource.startContainer)) return null

  const probe = document.createRange()
  probe.selectNodeContents(editor)
  probe.setEnd(endSource.endContainer, endSource.endOffset)
  const before = probe.toString()
  const at = before.lastIndexOf('@')
  if (at < 0) return null

  let counted = 0
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode() as Text | null
  while (node) {
    const next = counted + node.length
    if (at < next) {
      const r = document.createRange()
      r.setStart(node, at - counted)
      r.setEnd(endSource.endContainer, endSource.endOffset)
      return r
    }
    counted = next
    node = walker.nextNode() as Text | null
  }
  return null
}

export function placeCaretAfter(node: Node): void {
  const sel = window.getSelection()
  if (!sel) return
  const r = document.createRange()
  r.setStartAfter(node)
  r.collapse(true)
  sel.removeAllRanges()
  sel.addRange(r)
}
