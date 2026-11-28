



const PAIRS = {
  "(": ")",
  "[": "]",
  "{": "}",
  "<": ">",

  '"': '"',
};

function isTypingKeyEvent(e) {
  // ignore IME composition and modifier shortcuts
  if (e.isComposing) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return true;
}

function getSelectionRangeInRoot(root) {
  const sel = window.getSelection?.();
  if (!root || !sel || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  const node = sel.anchorNode;
  if (!node || !root.contains(node)) return null;

  return { sel, range };
}

function insertTextAtRange(range, text) {
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  return node;
}

function setCaretAfterNode(node, offset) {
  const sel = window.getSelection?.();
  if (!sel || !node) return;

  const r = document.createRange();
  r.setStart(node, offset);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
}

// Try to “skip over” an existing closer, e.g. typing ")" when next char is already ")"
function trySkipCloser(root, closer) {
  const info = getSelectionRangeInRoot(root);
  if (!info) return false;
  const { sel, range } = info;
  if (!range.collapsed) return false;

  // Only works reliably if caret is in a text node
  const container = range.startContainer;
  const offset = range.startOffset;

  if (container && container.nodeType === Node.TEXT_NODE) {
    const text = container.nodeValue || "";
    if (text[offset] === closer) {
      // move caret forward by 1
      const r = document.createRange();
      r.setStart(container, offset + 1);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      return true;
    }
  }
  return false;
}

/**
 * Handle bracket/quote pairing inside a contenteditable root.
 * Returns true if handled.
 */
export function handleAutoPairs(e, root) {
  if (!isTypingKeyEvent(e)) return false;

  const open = e.key;
  const close = PAIRS[open];
  if (!close) return false;

  const info = getSelectionRangeInRoot(root);
  if (!info) return false;

  const { range } = info;

  // Optional: for closers you type manually, skip if already present
  // (This only triggers if user types the closing char, not the open char.)
  // You asked only for open chars, so this is optional UX:
  // if (open === close && trySkipCloser(root, close)) return true;

  e.preventDefault();
  e.stopPropagation();

  // Wrap selection if any; otherwise insert pair and caret in middle
  if (!range.collapsed) {
    const selected = range.cloneContents();
    const wrapper = document.createElement("span");
    wrapper.appendChild(document.createTextNode(open));
    wrapper.appendChild(selected);
    wrapper.appendChild(document.createTextNode(close));

    range.deleteContents();
    range.insertNode(wrapper);

    // Put caret just before the closing char (end of wrapped content)
    const textNode = wrapper.lastChild; // should be text node containing `close`
    setCaretAfterNode(textNode, 0);     // before close char
    return true;
  }

  // Collapsed: insert open+close and place caret between
  const textNode = insertTextAtRange(range, open + close);
  setCaretAfterNode(textNode, 1); // between open and close
  return true;
}
