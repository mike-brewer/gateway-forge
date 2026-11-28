import { useCallback } from "react";
import { useMenuStore } from "../../../stores/useMenuStore";
import { ID } from "../../../utils/helpers";


/**
 * Allowed tags that survive sanitisation.
 * Everything else is stripped (text content kept, wrapper removed).
 */
const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "BR", "SPAN"]);

/**
 * Recursively walks a DOM tree and returns clean HTML that only keeps
 * bold / italic / underline formatting.
 *
 * ‑ <b>, <strong>  → <b>
 * ‑ <i>, <em>      → <i>
 * ‑ <u>            → <u>
 * ‑ <br>           → <br>
 * ‑ <span> with only bold/italic/underline style  → the right tag(s)
 * ‑ Everything else → just its text content (no wrapper)
 *
 * Returns an HTML string.
 */
function sanitizeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const tag = node.tagName;

    // Recurse into children first
    let inner = "";
    for (const child of node.childNodes) {
        inner += sanitizeNode(child);
    }

    // <br> → keep
    if (tag === "BR") return "<br>";

    // <b> / <strong> → <b>
    if (tag === "B" || tag === "STRONG") return `<b>${inner}</b>`;

    // <i> / <em> → <i>
    if (tag === "I" || tag === "EM") return `<i>${inner}</i>`;

    // <u> → <u>
    if (tag === "U") return `<u>${inner}</u>`;

    // <span> – check computed style for bold/italic/underline
    if (tag === "SPAN") {
        const s = node.style;
        let result = inner;
        if (s.fontWeight === "bold" || s.fontWeight === "700" || s.fontWeight === "800" || s.fontWeight === "900") {
            result = `<b>${result}</b>`;
        }
        if (s.fontStyle === "italic") {
            result = `<i>${result}</i>`;
        }
        if (s.textDecoration?.includes("underline") || s.textDecorationLine?.includes("underline")) {
            result = `<u>${result}</u>`;
        }
        return result;
    }

    // Everything else → unwrap (keep inner content only)
    return inner;
}


/**
 * Sanitises an HTML string by parsing it into a temporary DOM tree and
 * stripping out everything except bold, italic and underline tags.
 */
function sanitizeHtml(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    let cleaned = sanitizeNode(tmp);

    // Collapse duplicate <br>s that come from nested block elements
    cleaned = cleaned.replace(/(<br\s*\/?>){3,}/gi, "<br><br>");

    return cleaned.trim();
}


/**
 * Split HTML into separate paragraph strings.
 *
 * Looks for block-level boundaries in the original pasted HTML:
 *   <p>, <div>, <br><br>, etc.
 *
 * Returns an array of cleaned HTML strings (one per detected paragraph).
 * If only one paragraph is detected the array has one element.
 */
function splitIntoParagraphs(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html;

    const blocks = [];
    let current = "";

    function flush() {
        const trimmed = current.trim();
        if (trimmed && trimmed !== "<br>") {
            blocks.push(trimmed);
        }
        current = "";
    }

    for (const child of tmp.childNodes) {
        const tag = child.tagName;

        // Block‑level element → new paragraph boundary
        if (tag === "P" || tag === "DIV" || tag === "BLOCKQUOTE" ||
            tag === "H1" || tag === "H2" || tag === "H3" ||
            tag === "H4" || tag === "H5" || tag === "H6" ||
            tag === "UL" || tag === "OL" || tag === "LI" ||
            tag === "SECTION" || tag === "ARTICLE" || tag === "HR") {
            flush();
            // sanitize the block content itself
            current = sanitizeNode(child);
            flush();
            continue;
        }

        // Double <br> acts as a paragraph separator
        if (tag === "BR") {
            // Check next sibling for another <br>
            const next = child.nextSibling;
            if (next && next.tagName === "BR") {
                flush();
                continue;
            }
            // Single <br> – just append
            current += "<br>";
            continue;
        }

        current += sanitizeNode(child);
    }

    flush();

    // If nothing was detected as multiple blocks, return the whole thing as one
    if (blocks.length === 0) {
        const fallback = sanitizeHtml(html);
        return fallback ? [fallback] : [];
    }

    return blocks;
}


/**
 * usePasteController
 *
 * Returns an `onPaste` handler to attach to contentEditable elements in
 * paragraph / header sections.
 *
 * Behaviour:
 *  1. Intercepts all paste events.
 *  2. Strips formatting except bold, italic and underline.
 *  3. If the pasted content contains multiple paragraphs, opens a menu
 *     prompting the user to split into separate paragraph sections or
 *     merge everything into a single section.
 *
 * @param {object} opts
 * @param {object}   opts.section        – current section object
 * @param {Function} opts.updateSection  – (sectionId, patch) updater
 * @param {Function} opts.insertSection  – (type, afterId, data) inserter
 * @param {React.RefObject} opts.ref     – ref to the contentEditable element
 * @param {React.RefObject} opts.editorRef – ref to the editor container (for focus helpers)
 */
export function usePasteController({ section, updateSection, insertSection, ref, editorRef }) {
    return useCallback((e) => {
        e.preventDefault();

        const clipboardHtml = e.clipboardData.getData("text/html");
        const clipboardText = e.clipboardData.getData("text/plain");

        // If there's no HTML fall back to plain text
        const rawHtml = clipboardHtml || escapeText(clipboardText);
        if (!rawHtml) return;

        const paragraphs = splitIntoParagraphs(rawHtml);

        if (paragraphs.length === 0) return;

        // ---- Single paragraph: just insert inline ----
        if (paragraphs.length === 1) {
            insertCleanedAtCaret(ref.current, paragraphs[0]);
            flushContent(ref, section, updateSection);
            return;
        }

        // ---- Multiple paragraphs: prompt user ----
        const openMenu = useMenuStore.getState().openRoot;
        openMenu("paste-confirmation-menu", {
            type: "selection-menu",
            position: caretPosition(),
            collection: [
                {
                    label: "Split into multiple sections",
                    icon: "paragraph",
                    action: () => {
                        // First paragraph: insert at caret in current section
                        insertCleanedAtCaret(ref.current, paragraphs[0]);
                        flushContent(ref, section, updateSection);

                        // Remaining paragraphs: insert as new sections after current
                        let afterId = section.id;
                        for (let i = 1; i < paragraphs.length; i++) {
                            const newId = insertSection("paragraph", afterId, {
                                content: paragraphs[i],
                            });
                            afterId = newId;
                        }
                    },
                },
                {
                    label: "Paste into one section",
                    icon: "merge",
                    action: () => {
                        const merged = paragraphs.join("<br>");
                        insertCleanedAtCaret(ref.current, merged);
                        flushContent(ref, section, updateSection);
                    },
                },
            ],
        });
    }, [section, updateSection, insertSection, ref, editorRef]);
}


// ──────────── helpers ────────────

/** Escape plain text so it can be safely set as innerHTML. */
function escapeText(text) {
    if (!text) return "";
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n{2,}/g, "<br><br>")
        .replace(/\n/g, "<br>");
}

/** Insert sanitized HTML at the current caret position inside an element. */
function insertCleanedAtCaret(el, html) {
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    range.deleteContents();

    const frag = document.createRange().createContextualFragment(html);
    range.insertNode(frag);

    // Collapse caret to end of inserted content
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
}

/** Push the current innerHTML as a content update. */
function flushContent(ref, section, updateSection) {
    if (!ref.current) return;
    const html = ref.current.innerHTML || "";
    updateSection(section.id, { content: html });
}

/** Best-effort caret pixel position for menu placement. */
function caretPosition() {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (rect.x || rect.y) {
            return { x: rect.x, y: rect.y + rect.height + 4 };
        }
    }
    return { x: window.innerWidth / 2 - 100, y: window.innerHeight / 2 };
}
