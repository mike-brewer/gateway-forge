import { useCallback, useEffect, useRef } from "react";
import { useGetEntityColor } from "../../../utils/hooks/useColorManagement";
import { mixHexColors } from "../../../utils/colors";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useDocumentsStore } from "../../../stores/useDocumentsStore";
import { useTypesStore } from "../../../stores/useTypesStore";


/** Inline style keys that applyMentionResult manages on mention spans. */
const MANAGED_STYLE_KEYS = ['background', 'color', 'cursor', 'border', 'boxShadow', 'opacity'];

/**
 * Regex to strip managed inline styles from an HTML *string*.
 * Used for comparison purposes so that mention-style differences
 * don't trigger a destructive innerHTML replacement.
 */
const MANAGED_STYLE_RE = new RegExp(
  `\\s*(?:${MANAGED_STYLE_KEYS.map(k =>
    // camelCase → kebab-case for the HTML attribute, e.g. boxShadow → box-shadow
    k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())
  ).join('|')})\\s*:[^;"]*;?`,
  'gi'
);

/**
 * Strip application-managed mention styles from an HTML string.  This does NOT
 * touch the DOM — it's purely for string comparison / persistence.
 */
export function stripMentionStylesFromHtml(html) {
  // if html is an object, then use html.contains
  if (typeof html === 'object' && html !== null) {
    html = html?.content || '';
  };


  if (!html || !html?.includes('data-mention-id')) return html;
  // Within style="..." attributes on mention spans, remove managed properties
  return html.replace(
    /(data-mention-id="[^"]*"[^>]*style=")([^"]*)(")/gi,
    (match, before, styleContent, after) => {
      const cleaned = styleContent.replace(MANAGED_STYLE_RE, '').replace(/^\s*;+|;+\s*$/g, '').trim();
      return cleaned ? `${before}${cleaned}${after}` : before.replace(/\s*style="$/, '') + after.replace(/^"/, '');
    }
  );
}

/**
 * Strip application-managed inline styles from mention spans inside a live
 * DOM tree.  Use this right after setting innerHTML to prevent stale
 * baked-in colors from appearing before useMentionsOnSectionsChange runs.
 */
export function stripMentionManagedStyles(root) {
  if (!root) return;
  const mentions = root.querySelectorAll('span[data-mention-id]');
  mentions.forEach((el) => {
    for (const k of MANAGED_STYLE_KEYS) el.style[k] = '';
  });
}

/**
 * Return a sanitized copy of `html` with application-managed inline styles
 * removed from mention spans.  Operates on an off-DOM element so it never
 * touches the visible DOM.
 */
export function sanitizeMentionHtml(html) {
  if (!html || !html.includes('data-mention-id')) return html;
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  stripMentionManagedStyles(tmp);
  return tmp.innerHTML;
}

// Creates a marker that is easy to find later
export function makeMentionMarker(id) {
    const el = document.createElement("span");
    el.setAttribute("data-mention-marker", id);
    el.setAttribute("contenteditable", "false");
    // zero-width space gives it a caret box / rect
    el.textContent = "\u200B";
    return el;
}

export function insertMentionMarkerAtCaret(root, markerId) {
    const sel = window.getSelection?.();
    if (!root || !sel || sel.rangeCount === 0) return null;

    const range = sel.getRangeAt(0);
    // Ensure selection is inside this root
    const node = sel.anchorNode;
    if (!node || !root.contains(node)) return null;

    const marker = makeMentionMarker(markerId);

    // insert marker
    range.deleteContents();
    range.insertNode(marker);

    // move caret after marker so typing continues after it (optional)
    const r = document.createRange();
    r.setStartAfter(marker);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);

    return marker;
}

export function getMarkerRect(markerEl) {
    if (!markerEl) return null;

    // span.getBoundingClientRect usually works
    let rect = markerEl.getBoundingClientRect();

    // If rect is 0-size (rare), use a range around it
    if (!rect || (rect.width === 0 && rect.height === 0)) {
        const range = document.createRange();
        range.selectNode(markerEl);
        rect = range.getBoundingClientRect();
    }
    return rect;
}

export function makeMentionSpan(entity) {
    const el = document.createElement("span");
    el.setAttribute("contenteditable", "true");
    el.setAttribute("data-mention-id", entity?.id ?? "");
    el.setAttribute("data-mention-type", entity?.type ?? "entity");
    el.className = "mention"; // style via CSS if you want

    // Visible text
    el.textContent = `${entity?.name ?? entity?.label ?? "Unknown"}`;

    // Minimal inline styling (optional; you can do CSS instead)
    el.style.padding = "0 4px";
    el.style.borderRadius = "4px";
    el.style.whiteSpace = "nowrap";

    return el;
}

export function replaceMarkerWithMention(root, markerId, entity) {
    const sel = window.getSelection?.();
    if (!root || !markerId || !entity) return false;

    const marker = root.querySelector(`span[data-mention-marker="${String(markerId).replace(/"/g, '\\"')}"]`);
    if (!marker) return false;

    const mention = makeMentionSpan(entity);

    marker.replaceWith(mention);

    // Put caret AFTER the mention
    if (sel) {
        const r = document.createRange();
        r.setStartAfter(mention);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
    }

    // Optional: insert a normal space after mention for nicer typing
    // (many editors do this)
    const space = document.createTextNode("\u00A0");
    mention.after(space);
    if (sel) {
        const r = document.createRange();
        r.setStartAfter(space);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
    }

    return true;
}


// ---------------------------------------------------------------------------
// Document mention helpers
// ---------------------------------------------------------------------------

/**
 * Create a marker span used while the document-picker is open.
 * Mirrors makeMentionMarker but uses a different data attribute so the two
 * systems don't collide.
 */
export function makeDocMentionMarker(id) {
    const el = document.createElement("span");
    el.setAttribute("data-doc-mention-marker", id);
    el.setAttribute("contenteditable", "false");
    el.textContent = "\u200B";
    return el;
}

export function insertDocMentionMarkerAtCaret(root, markerId) {
    const sel = window.getSelection?.();
    if (!root || !sel || sel.rangeCount === 0) return null;

    const range = sel.getRangeAt(0);
    const node = sel.anchorNode;
    if (!node || !root.contains(node)) return null;

    const marker = makeDocMentionMarker(markerId);
    range.deleteContents();
    range.insertNode(marker);

    const r = document.createRange();
    r.setStartAfter(marker);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);

    return marker;
}

export function removeDocMentionMarker(root, markerId) {
    if (!root || !markerId) return false;
    const marker = root.querySelector(`span[data-doc-mention-marker="${cssEscapeAttr(markerId)}"]`);
    if (!marker) return false;
    marker.remove();
    return true;
}

export function removeAllDocMentionMarkers(root) {
    if (!root) return 0;
    const markers = root.querySelectorAll("span[data-doc-mention-marker]");
    const n = markers.length;
    markers.forEach((m) => m.remove());
    return n;
}

/**
 * Build the document-mention span that lives in the contentEditable.
 * data-mention-type="document" distinguishes it from entity mentions.
 */
export function makeDocMentionSpan(docId, displayText) {
    const el = document.createElement("span");
    el.setAttribute("contenteditable", "true");
    el.setAttribute("data-mention-id", docId);
    el.setAttribute("data-mention-type", "document");
    el.className = "mention mention--document";

    el.textContent = displayText || "Untitled";
    el.style.padding = "0 4px";
    el.style.borderRadius = "4px";
    el.style.whiteSpace = "nowrap";

    return el;
}

/**
 * Replace a doc-mention marker with the actual document mention span.
 */
export function replaceMarkerWithDocMention(root, markerId, docId, displayText) {
    const sel = window.getSelection?.();
    if (!root || !markerId || !docId) return false;

    const marker = root.querySelector(
        `span[data-doc-mention-marker="${cssEscapeAttr(markerId)}"]`
    );
    if (!marker) return false;

    const mention = makeDocMentionSpan(docId, displayText);
    marker.replaceWith(mention);

    // Place caret after the mention
    if (sel) {
        const r = document.createRange();
        r.setStartAfter(mention);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
    }

    // Insert a non-breaking space after the mention
    const space = document.createTextNode("\u00A0");
    mention.after(space);
    if (sel) {
        const r = document.createRange();
        r.setStartAfter(space);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
    }

    return true;
}

/**
 * Resolve a document mention's visual style.
 * Returns the same shape that `useMentionResolver` returns for entity mentions.
 */
export function resolveDocMention({ id, colors }) {
    const doc = useDocumentsStore.getState().byId?.[id];

    if (!doc || doc.deleted_at) {
        return {
            className: "mention--missing",
            title: "Missing document",
            style: {
                opacity: "0.6",
                textDecoration: "line-through",
            },
            dataset: { mentionStatus: "missing" },
        };
    }

    // Resolve document accent colour — custom type colour or orange default
    const types = useTypesStore.getState().types;
    const typeColor = types?.entity?.document?.color;
    let docColor = colors?.orange || '#e67e22';
    if (typeColor) {
        if (typeColor.startsWith('#')) docColor = typeColor;
        else if (colors?.[typeColor]) docColor = colors[typeColor];
    }

    const bg = `${docColor}26`; // 15 % fallback when bg is unknown

    return {
        className: "mention--document",
        title: doc.title || "Untitled",
        style: {
            background: bg,
            color: docColor,
            cursor: "pointer",
            borderBottom: `1.5px dashed ${docColor}`,
        },
        dataset: { mentionStatus: "ok" },
    };
}

/**
 * Like findMentionFromEvent but only matches document-type mentions.
 */
export function findDocMentionFromEvent(e) {
    let el = e.target;
    if (el && el.nodeType === Node.TEXT_NODE) el = el.parentElement;
    if (!el) return null;

    const mention = el.closest?.('span[data-mention-type="document"]');
    if (!mention) return null;

    return {
        el: mention,
        id: mention.getAttribute("data-mention-id"),
        type: "document",
    };
}


const MENTION_SELECTOR = 'span[data-mention-id]';

function nextPaint(fn) {
  // "double rAF" waits for child effects that set innerHTML
  requestAnimationFrame(() => requestAnimationFrame(fn));
}

function applyMentionResult(el, res) {
  el.classList.add("mention");

  const prevDyn = el.getAttribute("data-mention-class") || "";
  if (prevDyn) el.classList.remove(prevDyn);

  if (!res) {
    el.removeAttribute("title");
    el.removeAttribute("data-mention-class");
    // clear only what you manage
    el.style.background = "";
    el.style.color = "";
    el.style.border = "";
    el.style.boxShadow = "";
    el.style.opacity = "";
    // optional: clear datasets you set
    el.removeAttribute("data-mention-status");
    return;
  }

  if (res.title != null) el.title = String(res.title);

  if (res.dataset && typeof res.dataset === "object") {
    for (const [k, v] of Object.entries(res.dataset)) {
      if (v == null) el.removeAttribute(`data-${k}`);
      else el.setAttribute(`data-${k}`, String(v));
    }
  }

  if (res.className) {
    el.classList.add(res.className);
    el.setAttribute("data-mention-class", res.className);
  } else {
    el.removeAttribute("data-mention-class");
  }

  if (res.style && typeof res.style === "object") {
    for (const [k, v] of Object.entries(res.style)) {
      try { el.style[k] = v; } catch {}
    }
  }
}

/**
 * Styles mentions inside editorRef when `sections` change OR when
 * entity data changes (e.g. color updates).  The signature cache
 * prevents redundant DOM work when the resolved style hasn't changed.
 *
 * @param {React.RefObject<HTMLElement>} editorRef
 * @param {Array} sections - pass doc.sections
 * @param {(info:{id:string,type?:string,el:HTMLElement}) => (object|null)} resolveMention - SYNC
 */
export function useMentionsOnSectionsChange(editorRef, sections, resolveMention) {
  const lastSigRef = useRef(new WeakMap()); // el -> signature (skip unchanged)

  // Subscribe to entity store so we re-scan when any entity's data
  // (including color) changes.  The `byId` reference is replaced on
  // every entity update; the signature cache below keeps the actual
  // DOM work minimal.
  const entitiesById = useEntitiesStore((s) => s.byId);

  // Subscribe to documents store so document-mention styles update when
  // a target document is created, renamed, or deleted.
  const documentsById = useDocumentsStore((s) => s.byId);

  useEffect(() => {
    const root = editorRef?.current;
    if (!root || !root.querySelectorAll) return;

    // Core logic: query all mention spans and resolve/apply their styles.
    const resolveMentions = () => {
        const els = root.querySelectorAll(MENTION_SELECTOR);

        els.forEach((el) => {
            const id = el.getAttribute("data-mention-id");
            if (!id) return;

            const type = el.getAttribute("data-mention-type") || "entity";

            let res = null;
            try {
                res = resolveMention?.({ id, type, el });
            } catch (err) {
                console.warn("mention resolver error for", id, err);
                res = { className: "mention--error", dataset: { mentionStatus: "error" }, style: { opacity: "0.6" } };
            }

            const sig = JSON.stringify({
                id,
                type,
                c: res?.className || "",
                t: res?.title || "",
                d: res?.dataset || null,
                s: res?.style || null,
            });

            const prev = lastSigRef.current.get(el);
            if (prev === sig) return;

            lastSigRef.current.set(el, sig);
            applyMentionResult(el, res);
        });
    };

    // Run synchronously first to style any mentions already in the DOM.
    // This prevents the "no background on first load" flash.
    resolveMentions();

    // Also run after paint to catch child components (e.g. list items)
    // whose useContentUpdateEffect may set innerHTML after this effect.
    nextPaint(resolveMentions);
  }, [editorRef, sections, resolveMention, entitiesById, documentsById]);
}




export const useMentionResolver = (colors, getEntityColor) => useCallback(({ id, type }) => {
    // Document mentions
    if (type === "document") {
        return resolveDocMention({ id, colors });
    }

    // Entity mentions (default)
    const ent = useEntitiesStore.getState().byId?.[id];

    if (!ent) {
        return {
            className: "mention--missing",
            title: "Missing entity",
            style: { 
                opacity: "0.6",
                textDecoration: 'line-through'
            },
            dataset: { mentionStatus: "missing" },
        };
    }

    const color = getEntityColor?.(ent) || colors?.text;
    const bg = color ? `${color}33` : undefined; // 20 % fallback

    return {
        className: "mention--entity",
        title: ent.name || ent.label || id,
        style: {
            background: bg,
            color: color ?? colors?.text,
            cursor: 'pointer'
        },
        dataset: { mentionStatus: "ok" },
    };
}, [colors, getEntityColor]);


















function cssEscapeAttr(s) {
    return String(s).replace(/"/g, '\\"');
}

export function removeMentionMarker(root, markerId) {
    if (!root || !markerId) return false;
    const marker = root.querySelector(`span[data-mention-marker="${cssEscapeAttr(markerId)}"]`);
    if (!marker) return false;

    // Remove marker
    marker.remove();
    return true;
}

/**
 * Remove ALL leftover markers in a root (useful safety sweep).
 */
export function removeAllMentionMarkers(root) {
    if (!root) return 0;
    const markers = root.querySelectorAll("span[data-mention-marker]");
    const n = markers.length;
    markers.forEach((m) => m.remove());
    return n;
}









const ZWSP = "\u200B";

function isText(n) {
  return n && n.nodeType === Node.TEXT_NODE;
}
function isElement(n) {
  return n && n.nodeType === Node.ELEMENT_NODE;
}

function ensureLeftBoundary(mention) {
  let prev = mention.previousSibling;

  // If prev is a text node, trim trailing ZWSPs and add exactly one
  if (isText(prev)) {
    prev.nodeValue = prev.nodeValue.replace(/\u200B+$/g, "") + ZWSP;
    return;
  }

  // If prev is an element, it might be a zwsp-only span/text situation; just insert a text node
  mention.parentNode?.insertBefore(document.createTextNode(ZWSP), mention);
}

function ensureRightBoundary(mention) {
  let next = mention.nextSibling;

  // If next is a text node, trim leading ZWSPs and add exactly one
  if (isText(next)) {
    next.nodeValue = ZWSP + next.nodeValue.replace(/^\u200B+/g, "");
    return;
  }

  // Otherwise insert a text node after
  mention.parentNode?.insertBefore(document.createTextNode(ZWSP), next || null);
}

/**
 * Ensures each mention has EXACTLY one ZWSP on each side.
 * Works even if the browser merges text nodes or contains multiple ZWSPs inside one node.
 */
export function normalizeMentionBoundaries(root) {
  if (!root) return;

  const mentions = root.querySelectorAll('span[data-mention-id]');
  mentions.forEach((m) => {
    //ensureLeftBoundary(m);
    ensureRightBoundary(m);

    // Extra cleanup: if we ended up with separate zwsp-only nodes right next to the mention,
    // collapse them by pushing ZWSP into adjacent text nodes.
    // (Optional but helps keep DOM tidy)
    const p = m.parentNode;
    if (!p) return;

    // If previous sibling is a ZWSP-only text node AND previous-previous is text, merge
    const a = m.previousSibling;
    const b = a?.previousSibling;
    if (isText(a) && a.nodeValue === ZWSP && isText(b)) {
      b.nodeValue = b.nodeValue.replace(/\u200B+$/g, "") + ZWSP;
      a.remove();
    }

    // If next sibling is a ZWSP-only text node AND next-next is text, merge
    const c = m.nextSibling;
    const d = c?.nextSibling;
    if (isText(c) && c.nodeValue === ZWSP && isText(d)) {
      d.nodeValue = ZWSP + d.nodeValue.replace(/^\u200B+/g, "");
      c.remove();
    }
  });
}






// ─────────────────────────────────────────────────────────────────────────────
// Mention-name auto-sync
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Given a raw HTML string and a map of `{ [entityId]: newName }`,
 * updates the visible text of every matching entity mention span.
 * Only touches spans whose text has actually drifted from the new name.
 * Returns `null` if nothing changed (so callers can skip a write).
 */
export function updateMentionNamesInHtml(html, changedNames) {
    if (!html || !html.includes('data-mention-id')) {
        console.log('[mention-sync] updateMentionNamesInHtml: no data-mention-id in html, skipping. html snippet:', html?.slice?.(0, 120));
        return null;
    }

    const tmp = document.createElement('div');
    tmp.innerHTML = html;

    let changed = false;
    const mentions = tmp.querySelectorAll('span[data-mention-id]');
    console.log('[mention-sync] updateMentionNamesInHtml: found', mentions.length, 'mention span(s). changedNames keys:', Object.keys(changedNames));
    mentions.forEach((el) => {
        const type = el.getAttribute('data-mention-type') || 'entity';
        const id = el.getAttribute('data-mention-id');
        if (type === 'document') {
            console.log('[mention-sync]   skipping mention id:', id, '— type is', type);
            return;
        }
        if (!id || !(id in changedNames)) {
            console.log('[mention-sync]   skipping mention id:', id, '— not in changedNames');
            return;
        }
        const newName = changedNames[id];
        // Strip zero-width spaces when comparing — the DOM may have injected them
        const currentText = el.textContent.replace(/\u200B/g, '');
        console.log('[mention-sync]   mention id:', id, '| currentText:', JSON.stringify(currentText), '| newName:', JSON.stringify(newName));
        if (currentText !== newName) {
            el.textContent = newName;
            changed = true;
            console.log('[mention-sync]   → updated to:', JSON.stringify(newName));
        } else {
            console.log('[mention-sync]   → already matches, no change');
        }
    });

    console.log('[mention-sync] updateMentionNamesInHtml: changed=', changed);
    return changed ? tmp.innerHTML : null;
}

/**
 * Walk a document's sections (including list-item sub-content) and apply
 * `updateMentionNamesInHtml` to every `content` field.
 * Returns a new sections array if anything changed, otherwise `null`.
 */
export function syncSectionMentionNames(sections, changedNames) {
    if (!sections?.length || !Object.keys(changedNames).length) return null;

    let anySectionChanged = false;
    const nextSections = sections.map((section) => {
        let sectionChanged = false;

        // Top-level content
        let nextContent = section.content ?? null;
        if (nextContent) {
            const updated = updateMentionNamesInHtml(nextContent, changedNames);
            if (updated !== null) { nextContent = updated; sectionChanged = true; }
        }

        // List / table items with their own content
        let nextItems = section.items ?? null;
        if (nextItems) {
            const mappedItems = nextItems.map((item) => {
                let itemChanged = false;
                let ic = item.content ?? null;
                if (ic) {
                    const updated = updateMentionNamesInHtml(ic, changedNames);
                    if (updated !== null) { ic = updated; itemChanged = true; }
                }
                return itemChanged ? { ...item, content: ic } : item;
            });
            if (mappedItems.some((item, i) => item !== nextItems[i])) {
                nextItems = mappedItems;
                sectionChanged = true;
            }
        }

        if (sectionChanged) {
            anySectionChanged = true;
            return {
                ...section,
                ...(nextContent !== null ? { content: nextContent } : {}),
                ...(nextItems !== null ? { items: nextItems } : {}),
            };
        }
        return section;
    });

    return anySectionChanged ? nextSections : null;
}

/**
 * Hook that, when `syncEnabled` is true, watches for entity name changes and
 * persists updated mention text directly into the document's stored sections.
 *
 * On first enable (or on doc switch), it performs an immediate full sync of
 * ALL mentions in the document so existing stale names are fixed right away.
 * After that it diffs entity names and only writes when something changes.
 *
 * @param {object|null} doc - The current document object (from store)
 * @param {boolean} syncEnabled - Whether the mode is on for this doc
 */
export function useSyncMentionNames(doc, syncEnabled) {
    const entitiesById = useEntitiesStore((s) => s.byId);

    useEffect(() => {
        if (!syncEnabled || !doc?.id || !doc?.sections?.length) return;

        // Build name map for every live entity
        const allNames = {};
        for (const [id, ent] of Object.entries(entitiesById)) {
            if (!ent || ent.deleted_at) continue;
            allNames[id] = ent.name ?? '';
        }

        console.log('[mention-sync] sweeping doc:', doc.id, '| entities:', Object.keys(allNames).length, '| sections:', doc.sections.length);

        const nextSections = syncSectionMentionNames(doc.sections, allNames);
        console.log('[mention-sync] result:', nextSections ? 'CHANGED — persisting' : 'no changes needed');
        if (!nextSections) return;

        useDocumentsStore.getState().update(doc.id, { sections: nextSections });
    }, [entitiesById, syncEnabled, doc?.id]);
    // Deliberately NOT including doc.sections in deps — we read it fresh inside
    // via the store to avoid the update loop (write → sections change → re-run → write...)
}

export function findMentionFromEvent(e) {
  let el = e.target;

  // If click landed on a text node, climb to element
  if (el && el.nodeType === Node.TEXT_NODE) {
    el = el.parentElement;
  }

  if (!el) return null;

  // Look for nearest mention span
  const mention = el.closest?.('span[data-mention-id]');
  if (!mention) return null;

  return {
    el: mention,
    id: mention.getAttribute('data-mention-id'),
    type: mention.getAttribute('data-mention-type') || 'entity',
  };
}
