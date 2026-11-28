import { useCallback, useEffect, useRef, useState } from "react";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useDocumentsStore } from "../../../stores/useDocumentsStore";
import { useRelationsStore } from "../../../stores/useRelationsStore";
import { insertDocMentionMarkerAtCaret, getMarkerRect, replaceMarkerWithDocMention, removeAllDocMentionMarkers } from "./mention";


/**
 * Finds the top-level editor section ID for a focused element.
 * For paragraph/header sections, the element itself has the right data-section-id.
 * For list items, we walk up to find the parent [data-editor-section-id] wrapper.
 */
function resolveEditorSectionId(el) {
    if (!el) return null;
    // Walk up to the nearest EditorSection wrapper
    const wrapper = el.closest?.('[data-editor-section-id]');
    return wrapper?.dataset?.editorSectionId ?? null;
}

function normalizeColorToHex(rawColor) {
    if (!rawColor || typeof rawColor !== "string") return null;

    const value = rawColor.trim();
    if (!value) return null;

    if (value.startsWith("#")) {
        if (value.length === 4) {
            const r = value[1];
            const g = value[2];
            const b = value[3];
            return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
        }
        return value.toLowerCase();
    }

    const rgbMatch = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (rgbMatch) {
        const toHex = (n) => Number(n).toString(16).padStart(2, "0");
        return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
    }

    return value;
}

function removeInlineColorStyle(element) {
    if (!element || element.nodeType !== 1) return;

    if (element.style?.color) {
        element.style.removeProperty("color");
        if (!element.getAttribute("style")?.trim()) {
            element.removeAttribute("style");
        }
    }

    if (element.hasAttribute?.("color")) {
        element.removeAttribute("color");
    }
}

function clearColorInRange(range) {
    const commonRoot = range.commonAncestorContainer?.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer?.parentElement;
    if (!commonRoot) return;

    const targets = new Set();

    const startEl = range.startContainer?.nodeType === Node.TEXT_NODE
        ? range.startContainer.parentElement
        : range.startContainer;
    const endEl = range.endContainer?.nodeType === Node.TEXT_NODE
        ? range.endContainer.parentElement
        : range.endContainer;

    if (startEl) targets.add(startEl);
    if (endEl) targets.add(endEl);

    if (range.intersectsNode(commonRoot)) {
        targets.add(commonRoot);
    }

    const walker = document.createTreeWalker(commonRoot, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode();
    while (node) {
        if (range.intersectsNode(node)) {
            targets.add(node);
        }
        node = walker.nextNode();
    }

    for (const target of targets) {
        removeInlineColorStyle(target);
    }
}

function applyColorToSelection(el, color) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;

    const range = sel.getRangeAt(0);
    if (range.collapsed) return false;
    if (!el.contains(range.commonAncestorContainer)) return false;

    const fragment = range.extractContents();
    const span = document.createElement("span");
    span.style.color = color;
    span.appendChild(fragment);
    range.insertNode(span);

    const nextRange = document.createRange();
    nextRange.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(nextRange);
    return true;
}


/**
 * Tracks the currently focused section inside an editor container
 * and the formatting state (bold, italic, underline) of the current selection.
 *
 * Returns:
 *   activeSectionId  – the data-section-id of the focused contentEditable
 *   formatState       – { bold, italic, underline } booleans
 *   applyFormat       – (command) => void  (e.g. applyFormat('bold'))
 *   insertLink        – () => void  – prompts and inserts a link at caret
 *   getActiveSectionEl – () => HTMLElement  – the currently focused section element
 */
export function useEditorFormatting(editorRef, containerMounted, colors) {

        
    const [activeSectionId, setActiveSectionId] = useState(null);
    const [formatState, setFormatState] = useState({ bold: false, italic: false, underline: false, foreColor: null, insideDocMention: false });
    const activeSectionRef = useRef(null);
    const lastSelectionRef = useRef(null); // persistently saved selection range
    const selectionLockRef = useRef(false);

    const restoreSavedSelection = useCallback((el, saved) => {
        const selection = window.getSelection();
        if (!selection || !el) return false;

        if (selection.rangeCount > 0 && el.contains(selection.anchorNode)) {
            return true;
        }

        if (saved?.range) {
            try {
                selection.removeAllRanges();
                selection.addRange(saved.range);
                if (selection.rangeCount > 0 && el.contains(selection.anchorNode)) {
                    return true;
                }
            } catch (_) {
                // Range may no longer be valid after DOM updates
            }
        }

        const selectedText = saved?.selectedText;
        if (selectedText) {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
                const idx = node.textContent.indexOf(selectedText);
                if (idx >= 0) {
                    const range = document.createRange();
                    range.setStart(node, idx);
                    range.setEnd(node, idx + selectedText.length);
                    selection.removeAllRanges();
                    selection.addRange(range);
                    return true;
                }
            }
        }

        return false;
    }, []);

    // ── Query current formatting state ──
    const queryFormatState = useCallback(() => {
        const rawColor = document.queryCommandValue("foreColor");

        // Check if caret is inside a document mention
        const sel = window.getSelection();
        let insideDocMention = false;
        if (sel && sel.rangeCount > 0) {
            const node = sel.anchorNode;
            const el = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
            insideDocMention = !!el?.closest?.('span[data-mention-type="document"]');
        }

        setFormatState({
            bold: document.queryCommandState("bold"),
            italic: document.queryCommandState("italic"),
            underline: document.queryCommandState("underline"),
            foreColor: normalizeColorToHex(rawColor),
            insideDocMention,
        });
    }, []);

    // ── Apply a formatting command (bold / italic / underline) ──
    const applyFormat = useCallback((command, value = null) => {
        // Use lastSelectionRef as fallback if activeSectionRef was cleared by focusout
        const saved = lastSelectionRef.current;
        const el = activeSectionRef.current || saved?.element;
        if (!el) return;

        // Refocus the section
        el.focus();

        const restored = restoreSavedSelection(el, saved);
        if (saved?.range && !restored) {
            selectionLockRef.current = false;
            return;
        }

        if (command === "foreColor" && value) {
            const applied = applyColorToSelection(el, value);
            if (!applied) {
                document.execCommand(command, false, value);
            }
            el.dispatchEvent(new Event("input", { bubbles: true }));
            selectionLockRef.current = false;
            queryFormatState();
            return;
        }

        document.execCommand(command, false, value);
        selectionLockRef.current = false;
        queryFormatState();
    }, [queryFormatState, restoreSavedSelection]);

    const rememberSelection = useCallback(() => {
        const saved = lastSelectionRef.current;
        const el = activeSectionRef.current || saved?.element;
        if (!el) return;

        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;

        if (!el.contains(sel.anchorNode)) return;

        selectionLockRef.current = true;

        lastSelectionRef.current = {
            range: sel.getRangeAt(0).cloneRange(),
            collapsed: sel.isCollapsed,
            selectedText: sel.toString() || "",
            element: activeSectionRef.current || el,
        };
    }, []);

    const clearTextColor = useCallback(() => {
        const saved = lastSelectionRef.current;
        const el = activeSectionRef.current || saved?.element;
        if (!el) return;

        el.focus();

        const restored = restoreSavedSelection(el, saved);
        if (saved?.range && !restored) {
            selectionLockRef.current = false;
            return;
        }

        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;

        const range = sel.getRangeAt(0);

        if (range.collapsed) {
            const containerEl = range.startContainer?.nodeType === Node.TEXT_NODE
                ? range.startContainer.parentElement
                : range.startContainer;
            const styledAncestor = containerEl?.closest?.("[style*='color'], [color]");
            removeInlineColorStyle(styledAncestor);
            el.dispatchEvent(new Event("input", { bubbles: true }));
            selectionLockRef.current = false;
            queryFormatState();
            return;
        }

        clearColorInRange(range);
        el.dispatchEvent(new Event("input", { bubbles: true }));

        selectionLockRef.current = false;
        queryFormatState();
    }, [queryFormatState, restoreSavedSelection]);

    // ── Track focus changes inside the editor ──
    useEffect(() => {
        const container = editorRef?.current;
        if (!container) return;

        const onFocusIn = (e) => {
            // Match any contentEditable inside the editor (paragraphs, headers, list items, table cells)
            const el = e.target?.closest?.('[contenteditable="true"][data-section-id]')
                    || e.target?.closest?.('[contenteditable]');
            const sectionId = resolveEditorSectionId(el);
            setActiveSectionId(sectionId);
            activeSectionRef.current = el ?? null;
            selectionLockRef.current = false;
            queryFormatState();

            // Persist selection state immediately so toolbar buttons always have a target
            if (el) {
                const sel = window.getSelection();
                lastSelectionRef.current = {
                    range: sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null,
                    collapsed: sel ? sel.isCollapsed : true,
                    selectedText: sel ? (sel.toString() || "") : "",
                    element: el,
                };
            }
        };

        const onFocusOut = (e) => {
            // Only clear if focus is leaving the editor container entirely
            // Use a short delay to allow focusin on another section inside the container
            requestAnimationFrame(() => {
                const active = document.activeElement;
                if (!container || !container.contains || !container.contains(active)) {
                    setActiveSectionId(null);
                    activeSectionRef.current = null;
                    setFormatState({ bold: false, italic: false, underline: false, foreColor: null });
                }
            });
        };

        // ── Cmd+Click on links opens them externally ──
        const onClickLink = (e) => {
            if (!e.metaKey && !e.ctrlKey) return;
            const anchor = e.target?.closest?.("a[href]");
            if (!anchor) return;
            const href = anchor.getAttribute("href");
            if (href && (href.startsWith("http://") || href.startsWith("https://"))) {
                e.preventDefault();
                e.stopPropagation();
                window.api?.window?.openExternal?.(href);
            }
        };

        // ── Right-click context menu on links ──
        const onContextMenu = (e) => {
            const anchor = e.target?.closest?.("a[href]");
            if (!anchor) return;
            const href = anchor.getAttribute("href");
            if (!href) return;

            e.preventDefault();
            e.stopPropagation();

            const openMenu = useMenuStore.getState().openRoot;
            openMenu("link-context-menu", {
                type: "custom-menu",
                position: { x: e.clientX, y: e.clientY },
                sections: [
                    { bottomBorder: true, options: [
                            {
                                label: "Open Link",
                                icon: "open_in_new",
                                action: () => {
                                    window.api?.window?.openExternal?.(href);
                                    useMenuStore.getState().closeGroup("link-context-menu");
                                },
                            },
                            {
                                label: "Copy Link",
                                icon: "content_copy",
                                action: () => {
                                    navigator.clipboard?.writeText?.(href);
                                    useMenuStore.getState().closeGroup("link-context-menu");
                                },
                            },
                        ],
                    },
                    { options: [
                            {
                                label: "Remove Link",
                                icon: "link_off",
                                color: "salmon",
                                action: () => {
                                    // Replace the <a> with its text content
                                    const text = document.createTextNode(anchor.textContent);
                                    anchor.parentNode?.replaceChild(text, anchor);
                                    // Persist the change
                                    const editable = anchor.closest?.('[contenteditable="true"][data-section-id]')
                                                  || anchor.closest?.('[contenteditable]');
                                    if (editable) {
                                        editable.dispatchEvent(new Event("input", { bubbles: true }));
                                    }
                                    useMenuStore.getState().closeGroup("link-context-menu");
                                },
                            },
                        ],
                    },
                ],
            });
        };

        if (container && container.addEventListener) {
            container.addEventListener("focusin", onFocusIn);
            container.addEventListener("focusout", onFocusOut);
            container.addEventListener("click", onClickLink);
            container.addEventListener("contextmenu", onContextMenu);
        }

        return () => {
            if (container && container.removeEventListener) {
                container.removeEventListener("focusin", onFocusIn);
                container.removeEventListener("focusout", onFocusOut);
                container.removeEventListener("click", onClickLink);
                container.removeEventListener("contextmenu", onContextMenu);
            }
        };
    }, [editorRef, queryFormatState, containerMounted]);

    // ── Keep <a> tag colors in sync with theme ──
    useEffect(() => {
        const container = editorRef?.current;
        if (!container) return;
        const linkColor = colors?.blue || '#4a9eff';

        const colorLinks = (root) => {
            const anchors = root.querySelectorAll?.('a[href]') || [];
            for (const a of anchors) {
                if (a.style.color !== linkColor) a.style.color = linkColor;
            }
        };

        // Color any existing links
        colorLinks(container);

        // Watch for new/changed links
        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                for (const node of m.addedNodes) {
                    if (node.nodeType !== 1) continue;
                    if (node.tagName === 'A' && node.hasAttribute('href')) {
                        node.style.color = linkColor;
                    }
                    // Also check descendants
                    colorLinks(node);
                }
            }
        });
        try {
            observer.observe(container, { childList: true, subtree: true });
        } catch (_) {
            // container may not be a valid Node yet – skip observation
        }

        return () => observer.disconnect();
    }, [editorRef, containerMounted, colors?.blue]);

    // ── Listen for selection changes to update format state ──
    useEffect(() => {
        const onSelectionChange = () => {
            const container = editorRef?.current;
            if (!container || !container.contains) return;
            if (selectionLockRef.current) return;
            const active = document.activeElement;
            if (active && container.contains(active)) {
                queryFormatState();
                // Persist the current selection so toolbar actions can restore it
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0) {
                    const anchorNode = sel.anchorNode;
                    if (!anchorNode || !container.contains(anchorNode)) return;

                    lastSelectionRef.current = {
                        range: sel.getRangeAt(0).cloneRange(),
                        collapsed: sel.isCollapsed,
                        selectedText: sel.toString() || "",
                        element: activeSectionRef.current || lastSelectionRef.current?.element,
                    };
                }
            }
        };

        document.addEventListener("selectionchange", onSelectionChange);
        return () => document.removeEventListener("selectionchange", onSelectionChange);
    }, [editorRef, queryFormatState, containerMounted]);


    // ── Get the active section element (for mention insertion, etc.) ──
    const getActiveSectionEl = useCallback(() => {
        return activeSectionRef.current;
    }, []);

    // ── Insert a link at the current selection ──
    const insertLink = useCallback((e) => {
        // Use the persistently saved selection (captured before focus was lost)
        const saved = lastSelectionRef.current;
        const el = saved?.element || activeSectionRef.current;
        if (!el) return;

        const savedRange = saved?.range ?? null;
        // Capture the selected text now – it survives DOM node replacement
        const selectedText = window.getSelection()?.toString() || '';
        const hasSelection = selectedText.length > 0;

        const openMenu = useMenuStore.getState().openRoot;
        openMenu("link-input-menu", {
            type: "link-input-menu",
            position: {
                x: e?.clientX ?? window.innerWidth / 2 - 100,
                y: e?.clientY ?? window.innerHeight / 2,
            },
            onSubmit: (url) => {
                if (!url) return;
                el.focus();

                let rangeRestored = false;

                // Try to restore the saved DOM range
                if (savedRange) {
                    try {
                        const s = window.getSelection();
                        s.removeAllRanges();
                        s.addRange(savedRange);
                        // Verify the range landed inside our element
                        if (s.rangeCount > 0 && el.contains(s.anchorNode)) {
                            rangeRestored = true;
                        }
                    } catch (_) {
                        // Range nodes may have been destroyed by a re-render
                    }
                }

                // Fallback: find the selected text in the element and re-select it
                if (!rangeRestored && hasSelection && selectedText) {
                    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
                    let node;
                    while ((node = walker.nextNode())) {
                        const idx = node.textContent.indexOf(selectedText);
                        if (idx >= 0) {
                            const r = document.createRange();
                            r.setStart(node, idx);
                            r.setEnd(node, idx + selectedText.length);
                            const s = window.getSelection();
                            s.removeAllRanges();
                            s.addRange(r);
                            rangeRestored = true;
                            break;
                        }
                    }
                }

                const linkColor = colors?.blue || '#4a9eff';
                if (hasSelection && rangeRestored) {
                    document.execCommand("createLink", false, url);
                    const links = el.querySelectorAll('a[href]');
                    links.forEach((a) => {
                        a.style.color = linkColor;
                        a.style.textDecoration = "underline";
                        a.setAttribute("target", "_blank");
                        a.setAttribute("rel", "noopener noreferrer");
                    });
                } else {
                    const displayText = hasSelection ? selectedText : url;
                    const linkHtml = `<a href="${url}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;color:${linkColor}">${displayText}</a>`;
                    document.execCommand("insertHTML", false, linkHtml);
                }

                // Persist the change
                el.dispatchEvent(new Event("input", { bubbles: true }));

                const closeMenu = useMenuStore.getState().closeGroup;
                closeMenu("link-input-menu");
            },
        });
    }, []);

    // ── Insert a document mention at the current caret ──
    // Opens the document picker; on selection, inserts the doc mention span.
    const insertDocumentMention = useCallback((e, { entityId, documentId, updateSection, sectionId } = {}) => {
        const saved = lastSelectionRef.current;
        const el = saved?.element || activeSectionRef.current;
        if (!el) return;

        // Restore focus + caret
        el.focus();
        if (saved?.range) {
            try {
                const s = window.getSelection();
                s.removeAllRanges();
                s.addRange(saved.range);
            } catch (_) {}
        }

        const markerId = `doc-mention-${Math.random().toString(16).slice(2)}`;
        const markerEl = insertDocMentionMarkerAtCaret(el, markerId);
        if (!markerEl) return;

        const rect = getMarkerRect(markerEl);

        const openMenu = useMenuStore.getState().openRoot;
        openMenu("select-document-menu", {
            type: "select-document-menu",
            position: {
                x: rect?.left ?? e?.clientX ?? 0,
                y: rect?.bottom ?? e?.clientY ?? 0,
            },
            anchorRect: rect,
            onSelectDocument: (doc) => {
                if (!doc) return;
                replaceMarkerWithDocMention(el, markerId, doc.id, doc.title || "Untitled");

                // Persist the section content
                if (updateSection && sectionId) {
                    updateSection(sectionId, { content: el.innerHTML });
                } else {
                    el.dispatchEvent(new Event("input", { bubbles: true }));
                }

                // Create mention relation
                if (documentId && doc.id !== documentId) {
                    const relsStore = useRelationsStore.getState();
                    const existingRelIds = relsStore.byTypeBySource?.["mention"]?.[documentId] || [];
                    const alreadyLinked = existingRelIds.some(
                        (rId) => relsStore.byId[rId]?.target === doc.id
                    );
                    if (!alreadyLinked) {
                        relsStore.create({
                            type: "mention",
                            source: documentId,
                            target: doc.id,
                        });
                    }
                }
            },
            onCancel: () => {
                removeAllDocMentionMarkers(el);
                if (updateSection && sectionId) {
                    updateSection(sectionId, { content: el.innerHTML });
                }
            },
        });
    }, []);

    return {
        activeSectionId,
        formatState,
        applyFormat,
        rememberSelection,
        clearTextColor,
        insertLink,
        insertDocumentMention,
        getActiveSectionEl,
    };
}
