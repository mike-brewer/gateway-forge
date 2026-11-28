// ------------------------------
// Focus helpers scoped to editorRef
// ------------------------------







const SECTION_SELECTOR = '[contenteditable="true"][data-section-id]';








function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

// Minimal escape (your IDs look safe, but this prevents quotes breaking selectors)
function cssEscape(s) {
  return String(s).replace(/"/g, '\\"');
}


function focusWithCaret(el, { caret = "end", preventScroll = true } = {}) {
  if (!el) return;
  el.focus?.({ preventScroll });

  // ✅ if caret is null/undefined, do NOT touch selection
  if (caret == null) return;

  requestAnimationFrame(() => {
    placeCaretInContentEditable(el, caret);
  });
}



/**
 * Focus a section INSIDE editorRef only.
 * Supports:
 *   focusSection(editorRef, "next"|"prev", { fromId, caret })
 *   focusSection(editorRef, { id, caret })
 *   focusSection(editorRef, "someId", { caret })
 */
export function focusSection(editorRef, arg, options = {}) {
  const container = editorRef?.current;
  if (!container) return null;

  const sections = Array.from(container.querySelectorAll(SECTION_SELECTOR));
  if (!sections.length) return null;

  // normalize inputs
  let direction = null; // "next" | "prev"
  let id = null;

  if (arg === "next" || arg === "prev") {
    direction = arg;
  } else if (typeof arg === "string" && arg) {
    id = String(arg);
  } else if (arg && typeof arg === "object") {
    if (arg.direction === "next" || arg.direction === "prev") direction = arg.direction;
    if (arg.id != null) id = String(arg.id);
    options = { ...arg, ...options };
  } else {
    direction = "next";
  }

  const caret = options.caret === "start" ? "start" : "end";
  const preventScroll = options.preventScroll !== false;

  // by id
  if (id != null) {
    const target = sections.find((el) => el.dataset.sectionId === id);
    if (!target) return null;
    focusWithCaret(target, { caret, preventScroll });
    return target;
  }

  // determine current index (prefer fromId, because activeElement can be unreliable during deletion)
  let currentIndex = -1;

  if (options.fromId != null) {
    const fromId = String(options.fromId);
    currentIndex = sections.findIndex((el) => el.dataset.sectionId === fromId);
  } else {
    const active = document.activeElement;
    const current =
      active && container.contains(active)
        ? (active.matches?.(SECTION_SELECTOR) ? active : active.closest?.(SECTION_SELECTOR))
        : null;

    if (current) currentIndex = sections.indexOf(current);
  }

  if (currentIndex < 0) currentIndex = direction === "prev" ? sections.length : -1;

  const delta = direction === "prev" ? -1 : 1;
  const nextIndex = clamp(currentIndex + delta, 0, sections.length - 1);
  const target = sections[nextIndex] || null;

  if (!target) return null;
  focusWithCaret(target, { caret, preventScroll });
  return target;
}




export function focusSectionSoon(
  editorRef,
  id,
  { caret = "end", preventScroll = true, tries = 12, onFound } = {}
) {
  const container = editorRef?.current;
  if (!container || !id) return;

  const targetId = String(id);

  const tick = () => {
    const el = container.querySelector(`${SECTION_SELECTOR}[data-section-id="${cssEscape(targetId)}"]`);
    if (el) {
      // Focus first
      el.focus?.({ preventScroll });

      // Optionally set caret start/end
      if (caret === "start" || caret === "end") {
        requestAnimationFrame(() => placeCaretInContentEditable(el, caret));
      }

      // Notify caller AFTER focus/caret RAF runs
      if (typeof onFound === "function") {
        requestAnimationFrame(() => onFound(el));
      }
      return;
    }

    tries -= 1;
    if (tries > 0) requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}


/**
 * Places caret at start/end of contenteditable.
 */
export function placeCaretInContentEditable(root, where = "end") {
  const sel = window.getSelection?.();
  if (!root || !sel) return false;

  const range = document.createRange();
  range.selectNodeContents(root);
  range.collapse(where === "start");

  sel.removeAllRanges();
  sel.addRange(range);
  return true;
}





function getNodePath(root, node) {
  const path = [];
  let n = node;
  while (n && n !== root) {
    const parent = n.parentNode;
    if (!parent) break;
    path.push(Array.prototype.indexOf.call(parent.childNodes, n));
    n = parent;
  }
  return path.reverse();
}

function getNodeFromPath(root, path) {
  let n = root;
  for (const idx of path) {
    if (!n || !n.childNodes || !n.childNodes[idx]) return null;
    n = n.childNodes[idx];
  }
  return n;
}

export function saveCaret(root) {
  const sel = window.getSelection?.();
  if (!root || !sel || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  if (!range.collapsed) return null;

  const node = range.startContainer;
  if (!node || !root.contains(node)) return null;

  return {
    path: getNodePath(root, node),
    offset: range.startOffset,
  };
}

export function restoreCaret(root, saved) {
  const sel = window.getSelection?.();
  if (!root || !sel || !saved) return false;

  const node = getNodeFromPath(root, saved.path);
  if (!node) return false;

  const range = document.createRange();
  const maxOffset = node.nodeType === Node.TEXT_NODE
    ? node.nodeValue.length
    : node.childNodes.length;

  const offset = Math.max(0, Math.min(saved.offset, maxOffset));
  range.setStart(node, offset);
  range.collapse(true);

  sel.removeAllRanges();
  sel.addRange(range);
  return true;
}
