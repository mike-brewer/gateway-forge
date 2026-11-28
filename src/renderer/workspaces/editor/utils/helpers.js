



/**
 * Returns HTML from the start of `root` up to the caret.
 * If selection isn't inside root, returns null.
 */
export function getHtmlBeforeCaret(root) {
  const sel = window.getSelection?.();
  if (!root || !sel || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  if (!range.collapsed) {
    // If you want "caret" behavior even with selection,
    // collapse to the selection end:
    // const r = range.cloneRange(); r.collapse(false); ...
  }

  // Ensure selection is inside root
  const anchorNode = sel.anchorNode;
  if (!anchorNode || !root.contains(anchorNode)) return null;

  const r = range.cloneRange();
  r.selectNodeContents(root);
  r.setEnd(range.endContainer, range.endOffset);

  const frag = r.cloneContents();
  const div = document.createElement("div");
  div.appendChild(frag);
  return div.innerHTML;
}

/**
 * Returns HTML from the caret to the end of `root`.
 * If selection isn't inside root, returns null.
 */
export function getHtmlAfterCaret(root) {
  const sel = window.getSelection?.();
  if (!root || !sel || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  if (!range.collapsed) {
    // See note in getHtmlBeforeCaret
  }

  const anchorNode = sel.anchorNode;
  if (!anchorNode || !root.contains(anchorNode)) return null;

  const r = range.cloneRange();
  r.selectNodeContents(root);
  r.setStart(range.startContainer, range.startOffset);

  const frag = r.cloneContents();
  const div = document.createElement("div");
  div.appendChild(frag);
  return div.innerHTML;
}








/**
 * True if the caret is at the very start of `root` (ignores zero-width chars).
 * Note: returns false if selection is not collapsed or not inside root.
 */
export function isCaretAtStart(root) {
  const sel = window.getSelection?.();
  if (!root || !sel || sel.rangeCount === 0) return false;

  const range = sel.getRangeAt(0);
  if (!range.collapsed) return false;

  const node = sel.anchorNode;
  if (!node || !root.contains(node)) return false;

  // Build a range from root-start → caret and check if it has any "real" text
  const r = range.cloneRange();
  r.selectNodeContents(root);
  r.setEnd(range.startContainer, range.startOffset);

  const frag = r.cloneContents();

  // If you consider <img>, <br>, etc. as content "before caret", add SHOW_ELEMENT too.
  const walker = document.createTreeWalker(
    frag,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(n) {
        const t = (n.textContent || "").replace(/[\u200B\uFEFF]/g, "");
        return t.length ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    }
  );

  return !walker.nextNode();
}

/**
 * (Optional) mirror helper
 */
export function isCaretAtEnd(root) {
  const sel = window.getSelection?.();
  if (!root || !sel || sel.rangeCount === 0) return false;

  const range = sel.getRangeAt(0);
  if (!range.collapsed) return false;

  const node = sel.anchorNode;
  if (!node || !root.contains(node)) return false;

  const r = range.cloneRange();
  r.selectNodeContents(root);
  r.setStart(range.startContainer, range.startOffset);

  const frag = r.cloneContents();
  const walker = document.createTreeWalker(
    frag,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(n) {
        const t = (n.textContent || "").replace(/[\u200B\uFEFF]/g, "");
        return t.length ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    }
  );

  return !walker.nextNode();
}


/**
 * Convert a hex color ("#rrggbb" or "#rgb") + opacity (0-100) to an rgba() string.
 */
export function hexToRgba(hex, opacity = 100) {
    if (!hex) return undefined;
    let h = hex.replace('#', '');
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    const a = Math.max(0, Math.min(100, opacity ?? 100)) / 100;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * Build an inline style object from a section's `style` sub-object.
 * Resolves theme color keys via the `colors` map.
 */
export function buildSectionStyle(sectionStyle, colors) {
    if (!sectionStyle) return null;
    const s = {};
    // Padding (per-side)
    if (sectionStyle.paddingTop != null)    s.paddingTop    = `${sectionStyle.paddingTop}px`;
    if (sectionStyle.paddingRight != null)  s.paddingRight  = `${sectionStyle.paddingRight}px`;
    if (sectionStyle.paddingBottom != null) s.paddingBottom = `${sectionStyle.paddingBottom}px`;
    if (sectionStyle.paddingLeft != null)   s.paddingLeft   = `${sectionStyle.paddingLeft}px`;
    // Background
    if (sectionStyle.background) {
        const resolved = sectionStyle.background.startsWith('#')
            ? sectionStyle.background
            : (colors?.[sectionStyle.background] || sectionStyle.background);
        s.background = hexToRgba(resolved, sectionStyle.backgroundOpacity ?? 100);
    }
    // Border
    if (sectionStyle.borderWidth) {
        const bColor = sectionStyle.borderColor
            ? (sectionStyle.borderColor.startsWith('#')
                ? sectionStyle.borderColor
                : (colors?.[sectionStyle.borderColor] || sectionStyle.borderColor))
            : (colors?.border || '#888');
        s.border = `${sectionStyle.borderWidth}px ${sectionStyle.borderStyle || 'solid'} ${bColor}`;
    }
    // Border Radius
    if (sectionStyle.borderRadius != null) s.borderRadius = `${sectionStyle.borderRadius}px`;
    // Return null when empty so callers can skip spreading
    return Object.keys(s).length ? s : null;
}
