import { useCallback, useEffect } from "react";
import { useDocumentsStore } from "../../../stores/useDocumentsStore";
import { ID } from "../../../utils/helpers";
import { focusSection, focusSectionSoon, placeCaretInContentEditable, restoreCaret, saveCaret } from "./focus";
import { getHtmlAfterCaret, getHtmlBeforeCaret, isCaretAtEnd, isCaretAtStart } from "./helpers";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useStateStore } from "../../../stores/useStateStore";
import { findMentionFromEvent, findDocMentionFromEvent, getMarkerRect, insertMentionMarkerAtCaret, insertDocMentionMarkerAtCaret, normalizeMentionBoundaries, removeAllMentionMarkers, removeAllDocMentionMarkers, replaceMarkerWithMention, replaceMarkerWithDocMention, sanitizeMentionHtml, stripMentionStylesFromHtml } from "./mention";
import { useRelationsStore } from "../../../stores/useRelationsStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";


/**
 * Navigate to a document within the current workspace layout.
 * Accepts the explicit `layoutIndex` so the caller determines which layout
 * to update (important when the same entity is open in multiple layouts).
 * Falls back to layout 0 when layoutIndex is not supplied.
 */
export function navigateToDocInWorkspace(targetDocId, layoutIndex = 0) {
    const store = useStateStore.getState();
    const docsStore = useDocumentsStore.getState();
    const entitiesStore = useEntitiesStore.getState();
    const targetDoc = docsStore.byId?.[targetDocId];
    if (!targetDoc) return;

    const parentEntityId = targetDoc.parent_id;
    const parentEntity = entitiesStore.byId?.[parentEntityId];
    if (!parentEntityId || !parentEntity) return;

    const l = store.state?.layouts?.[layoutIndex] || {};
    const recent = l.recentlyOpened || [];
    const currentOpened = l.openedDocuments || {};

    store.updateLayout(layoutIndex, {
        entityId: parentEntityId,
        recentlyOpened: [parentEntityId, ...recent.filter((id) => id !== parentEntityId)],
        openedDocuments: { ...currentOpened, [parentEntityId]: targetDoc.id },
    });
}






export const useInsertSection = (documentId, pushHistory) => useCallback((type, afterId, data={}) => {
    const doc = useDocumentsStore.getState().byId[documentId];
    if (!doc) return;

    let newSection = {
        id: ID(),
        type,
        ...data
    };
    let newSections = [...(doc.sections || [])];
    if (afterId) {
        let index = newSections.findIndex(s => s.id === afterId);
        newSections.splice(index + 1, 0, newSection);
    } else {
        newSections.push(newSection);
    };

    let oldSections = [...(doc.sections || [])];

    useDocumentsStore.getState().update(documentId, { sections: newSections });


    pushHistory({
        type: 'Insert Section',
        undo: () => {
            useDocumentsStore.getState().update(documentId, { sections: oldSections });
        },
        redo: () => {
            useDocumentsStore.getState().update(documentId, { sections: newSections });
        }
    });


    return newSection.id;
}, [documentId, pushHistory]);



export const useUpdateSection = (documentId, pushHistory) => useCallback((sectionId, patch, override) => {
    const doc = useDocumentsStore.getState().byId[documentId];
    if (!doc) return;

    let newSections = (doc.sections || []).map(s => {
        if (s.id === sectionId) {
            return {
                ...(override || s),
                ...patch
            };
        }
        return s;
    });

    useDocumentsStore.getState().update(documentId, { sections: newSections });

    let oldSections = [...(doc.sections || [])];
    
    pushHistory({
        type: 'Update Section',
        undo: () => {
            useDocumentsStore.getState().update(documentId, { sections: oldSections });
        },
        redo: () => {
            useDocumentsStore.getState().update(documentId, { sections: newSections });
        }
    });


    return sectionId;
}, [documentId, pushHistory]);



/**
 * Atomic split: update the current section's content AND insert a new section
 * after it in a single store write + single history entry.
 * Eliminates the flicker caused by two separate store updates.
 */
export const useSplitSection = (documentId, pushHistory) => useCallback((sectionId, beforeContent, newType, newData = {}) => {
    const doc = useDocumentsStore.getState().byId[documentId];
    if (!doc) return null;

    const oldSections = [...(doc.sections || [])];
    const newSection = {
        id: ID(),
        type: newType,
        ...newData,
    };

    // Build new sections array: update current section's content AND insert new section after it
    const newSections = [];
    for (const s of oldSections) {
        if (s.id === sectionId) {
            newSections.push({ ...s, content: beforeContent });
            newSections.push(newSection);
        } else {
            newSections.push(s);
        }
    }

    // Single atomic store write
    useDocumentsStore.getState().update(documentId, { sections: newSections });

    // Single history entry
    pushHistory({
        type: 'Split Section',
        undo: () => {
            useDocumentsStore.getState().update(documentId, { sections: oldSections });
        },
        redo: () => {
            useDocumentsStore.getState().update(documentId, { sections: newSections });
        }
    });

    return newSection.id;
}, [documentId, pushHistory]);



// utils/hooks.js (or wherever)
export function makeCaretMarkerHtml(markerId) {
  if (!markerId) return "";
  return `<span contenteditable="false" data-caret-marker="${markerId}">\u200B</span>`;
}

export const useDeleteSection = (documentId, pushHistory, entityId) => useCallback((sectionId, options = {}) => {
    const doc = useDocumentsStore.getState().byId[documentId];
    if (!doc) return null;

    const sections = doc.sections || [];
    const index = sections.findIndex(s => s.id === sectionId);
    const section = sections[index];

    let mergedIntoId = null;
    let newSections = sections.filter(s => s.id !== sectionId);

    if (options.appendContent && (section?.type === "paragraph" || section?.type === "header")) {
        const prevSection = sections[index - 1];

        if (prevSection && (prevSection.type === "paragraph" || prevSection.type === "header")) {
        mergedIntoId = prevSection.id;

        const markerHtml = makeCaretMarkerHtml(options.markerId);

        newSections = newSections.map(s => {
            if (s.id === prevSection.id) {
            return {
                ...s,
                // IMPORTANT: marker sits BETWEEN old content and appended content
                content: (s.content || "") + markerHtml + (options.appendContent || "")
            };
            }
            return s;
        });
        }
    }

    useDocumentsStore.getState().update(documentId, { sections: newSections });

    // reconcile mention relations after section deletion
    syncMentionRelations(documentId);

    // reconcile doc-mention relations after section deletion
    syncDocMentionRelations(documentId);

    let oldSections = [...(doc.sections || [])];
    
    pushHistory({
        type: 'Delete Section',
        undo: () => {
            useDocumentsStore.getState().update(documentId, { sections: oldSections });
        },
        redo: () => {
            useDocumentsStore.getState().update(documentId, { sections: newSections });
        }
    });


    return mergedIntoId;
}, [documentId, pushHistory, entityId]);








export const useContentUpdateEffect = (ref, section, updateSection, restoringRef, isIsolated, isListItem) => useEffect(() => {
    const el = ref.current;
    if (!el || section?.content === undefined) return;
    if (restoringRef.current) {
        restoringRef.current -= 1;
        return;
    }

    const isActive = document.activeElement === el;

    // â”€â”€ Skip destructive innerHTML replacement if content hasn't actually changed â”€â”€
    // This preserves live DOM nodes (and any Range references held elsewhere).
    const isOnlyBr = (s) => /^(<br\s*\/?>\s*)+$/i.test(s);
    const normalize = (html) => {
        let h = html || '';
        if (isOnlyBr(h)) h = '';
        h = h.replaceAll('\n', '').replaceAll('<div><br></div>', isIsolated ? '<br>' : '').replace(/<\/?div[^>]*>/gi, '');
        if (h === ' ' || isOnlyBr(h)) h = '';
        return h;
    };
    const normalizedIncoming = normalize(stripMentionStylesFromHtml(section.content));
    const normalizedCurrent = normalize(stripMentionStylesFromHtml(el.innerHTML));
    if (normalizedCurrent === normalizedIncoming) {
        normalizeMentionBoundaries(el);
        return;
    }

    // Only save caret for normal updates
    const saved = isActive ? saveCaret(el) : null;

    // Apply content
    el.innerHTML = section.content;
    if (isOnlyBr(el.innerHTML)) el.innerHTML = ''; // prevent lone <br> from sticking around in empty sections
    
    el.innerHTML = el.innerHTML
        .replaceAll('\n', '')
        .replaceAll('<div><br></div>', isIsolated ? '<br>' : '')
        .replace(/<\/?div[^>]*>/gi, '');

    if (el.innerHTML === ' ' || isOnlyBr(el.innerHTML)) el.innerHTML = '';

    // Normalize mention boundaries
    normalizeMentionBoundaries(el);

    // âœ… PRIORITY: if a merge marker exists, place caret there and remove marker
    const marker = el.querySelector('span[data-caret-marker]');
    if (marker && isActive) {
        restoringRef.current = 1; // prevent one content update after this
        if (isListItem) {
            restoringRef.current = 3; // list sections have one extra update due to itemsRef, so prevent two updates
        };
        const sel = window.getSelection?.();
        if (sel) {
            const r = document.createRange();
            r.setStartBefore(marker);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
        }

        marker.remove();

        // Persist cleaned HTML so marker doesn't reappear
        // (this causes one extra store update but is stable)
        updateSection(section.id, { content: el.innerHTML });
        return; // IMPORTANT: don't run restoreCaret after this
    }

    // Otherwise restore caret normally
    if (isActive) {
        const ok = restoreCaret(el, saved);
        if (!ok) {
            const sel = window.getSelection?.();
            if (sel) {
                const r = document.createRange();
                r.selectNodeContents(el);
                r.collapse(false);
                sel.removeAllRanges();
                sel.addRange(r);
            }
        }
    }
}, [section?.content, section?.id, updateSection, isIsolated, isListItem]);










export const useContentKeyHandler = (
  ref,
  section,
  updateSection,
  insertSection,
  deleteSection,
  ignoreBlurRef,
  editorRef,
  isIsolated,
  isListItem=false,
  parent = null,
  splitSection = null,
  entityId = null,
  documentId = null
) => useCallback((e) => {

    if (!isIsolated) {
        if (e.ctrlKey && ['1', '2', '3', '4', '5', '6'].includes(e.key)) {
            e.preventDefault();
            const headerLevel = parseInt(e.key);
            const newId = parent
                ? parent.insertSection('header', parent?.section?.id, { level: headerLevel })
                : insertSection('header', section.id, { level: headerLevel });
            setTimeout(() => {
                focusSectionSoon(editorRef, newId, { caret: "start" });
            }, 1);
            return;
        }

        if (e.ctrlKey && e.key === 'p') {
            e.preventDefault();
            const newId = parent
                ? parent.insertSection('paragraph', parent?.section?.id)
                : insertSection('paragraph', section.id);
            setTimeout(() => {
                focusSectionSoon(editorRef, newId, { caret: "start" });
            }, 1);
            return;
        }

        if (e.ctrlKey && e.key === 'l') {
            e.preventDefault();
            const firstItemId = `item-${ID()}`;
            const newId = parent
                ? parent.insertSection('list', parent?.section?.id, { items: [ { id: firstItemId, content: '' }] })
                : insertSection('list', section.id, { items: [ { id: firstItemId, content: '' }] });
            setTimeout(() => {
                focusSectionSoon(editorRef, firstItemId, { caret: "start" });
            }, 1);
            return;
        };
    }

    // â”€â”€â”€ isolated mode: Enter inserts <br> (like shift+enter) â”€â”€â”€
    if (isIsolated && e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        document.execCommand('insertLineBreak');
        return;
    }


      // ----- ENTER: split section -----
    if (!isIsolated && e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        ignoreBlurRef.current = true;

        const before = getHtmlBeforeCaret(ref.current) || "";
        const after = getHtmlAfterCaret(ref.current) || "";

        // â”€â”€ List item: if this is the last item AND it's empty, break out of the list â”€â”€
        if (isListItem && parent) {
            const content = ref.current?.textContent?.trim() || "";
            const items = parent.section?.items || [];
            const isLast = items.length > 0 && items[items.length - 1]?.id === section?.id;

            if (isLast && content === "") {
                // Remove this empty item
                deleteSection(section?.id);

                // Insert a paragraph section after the parent list section
                requestAnimationFrame(() => {
                    const newId = parent.insertSection("paragraph", parent?.section?.id, { content: "" });
                    setTimeout(() => {
                        focusSectionSoon(editorRef, newId, { caret: "start" });
                    }, 1);
                });
                return;
            }
        }

        // Immediately update the DOM so the current section shows only `before`.
        // This prevents useContentUpdateEffect from doing a destructive innerHTML
        // replacement (the normalize check will see they match and skip it).
        ref.current.innerHTML = before;

        // Clear selection so the caret doesn't flash at position 0 of this section
        // while we wait for the new section to mount.
        window.getSelection()?.removeAllRanges();
        ref.current.blur();

        let newSectionData = { content: after };
        if (isListItem) {
            newSectionData.level = section?.level || 0;
        };

        // Use atomic splitSection when available (single store write + single history entry)
        // to avoid the flicker from two separate store updates.
        let newId;
        if (splitSection) {
            newId = splitSection(section?.id, before, "paragraph", newSectionData);
        } else {
            // Fallback: two separate writes (may flicker)
            updateSection(section?.id, { content: before });
            newId = insertSection("paragraph", section?.id, newSectionData);
        }

        // Small delay so React commits the new section to the DOM before we start polling
        setTimeout(() => {
            focusSectionSoon(editorRef, newId, { caret: "start" });
        }, 0);

        return;
    };

      // ----- BACKSPACE: delete section when caret at start -----
    if (!isIsolated &&e.key === "Backspace") {
        if (isCaretAtStart(ref.current)) {

            // â”€â”€ List item: first item â†’ remove it; if only item â†’ remove entire list â”€â”€
            if (isListItem && parent) {
                const items = parent.section?.items || [];
                const isFirst = items.length > 0 && items[0]?.id === section?.id;

                if (isFirst) {
                    e.preventDefault();
                    e.stopPropagation();
                    ignoreBlurRef.current = true;

                    const appendHtml = ref.current?.innerHTML || "";

                    // Find the previous section BEFORE deleting (so the DOM reference still exists)
                    const prevEl = focusSection(editorRef, "prev", {
                        fromId: section?.id,
                        caret: null,
                    });
                    const prevId = prevEl?.dataset?.sectionId || null;

                    if (items.length === 1) {
                        // Only item in the list â†’ delete the entire list section
                        parent.deleteSection(parent.section?.id);
                    } else {
                        // Remove just this first item
                        deleteSection(section?.id);
                    }

                    // Merge content into previous section if there's content to append
                    if (prevId && appendHtml) {
                        const markerId = `m-${Math.random().toString(16).slice(2)}`;
                        const markerHtml = makeCaretMarkerHtml(markerId);
                        const prevContent = prevEl?.innerHTML || "";
                        parent.updateSection(prevId, {
                            content: prevContent + markerHtml + appendHtml,
                        });
                        setTimeout(() => {
                            focusSectionSoon(editorRef, prevId, { caret: null });
                        }, 1);
                    } else if (prevEl) {
                        requestAnimationFrame(() => {
                            prevEl.focus();
                            placeCaretInContentEditable(prevEl, "end");
                        });
                    }

                    return;
                }
            }

            e.preventDefault();
            e.stopPropagation();
            ignoreBlurRef.current = true;

            const appendHtml = ref.current?.innerHTML || "";

            // find prev inside this editor
            const prevEl = focusSection(editorRef, "prev", {
                fromId: section?.id,
                caret: null,
            });
            const prevId = prevEl?.dataset?.sectionId || null;
            if (!prevId) return;

            const markerId = `m-${Math.random().toString(16).slice(2)}`;

            requestAnimationFrame(() => {
                const mergedIntoId = deleteSection(section?.id, {
                    appendContent: appendHtml,
                    markerId,
                });

                const targetId = mergedIntoId || prevId;

                setTimeout(() => {
                    // Make sure the prev section becomes active
                    focusSectionSoon(editorRef, targetId, { caret: null });
                    // DO NOT manually place caret here ” let useContentUpdateEffect
                    // find the marker after the DOM updates and position there.
                }, 1);
            });

            return;
        }
    }

    // ── [[ double-bracket: open document mention picker ──
    if (e.key === "[") {
        const root = ref.current;
        if (!root) return;

        // Check if the character just before the caret is already a "["
        const sel = window.getSelection?.();
        if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            const node = range.startContainer;
            const offset = range.startOffset;

            // Must be in a text node with at least 1 character before the caret
            if (node && node.nodeType === Node.TEXT_NODE && offset >= 1) {
                const charBefore = node.textContent[offset - 1];
                if (charBefore === "[") {
                    // We have "[[" — prevent the second bracket from being typed
                    e.preventDefault();
                    e.stopPropagation();
                    ignoreBlurRef.current = true;

                    // Remove the first "[" that was already typed
                    node.textContent =
                        node.textContent.slice(0, offset - 1) +
                        node.textContent.slice(offset);

                    // Place caret at the deletion point
                    const r = document.createRange();
                    r.setStart(node, Math.max(0, offset - 1));
                    r.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(r);

                    const markerId = `doc-mention-${Math.random().toString(16).slice(2)}`;
                    const markerEl = insertDocMentionMarkerAtCaret(root, markerId);
                    if (!markerEl) return;

                    const rect = getMarkerRect(markerEl);

                    const openMenu = useMenuStore.getState().openRoot;
                    openMenu("select-document-menu", {
                        type: "select-document-menu",
                        position: {
                            x: rect?.left ?? 0,
                            y: rect?.bottom ?? 0,
                        },
                        anchorRect: rect,
                        onSelectDocument: (doc) => {
                            if (!doc) return;

                            replaceMarkerWithDocMention(root, markerId, doc.id, doc.title || "Untitled");
                            updateSection(section?.id, { content: root.innerHTML });

                            // Create mention relation (current doc → target doc)
                            const currentDocId = documentId || useDocumentsStore.getState().bySource?.[entityId]?.[0];
                            if (currentDocId && doc.id !== currentDocId) {
                                const relsStore = useRelationsStore.getState();
                                const existingRelIds = relsStore.byTypeBySource?.["mention"]?.[currentDocId] || [];
                                const alreadyLinked = existingRelIds.some(
                                    (rId) => relsStore.byId[rId]?.target === doc.id
                                );
                                if (!alreadyLinked) {
                                    relsStore.create({
                                        type: "mention",
                                        source: currentDocId,
                                        target: doc.id,
                                    });
                                }
                            }
                        },
                        onCancel: () => {
                            removeAllDocMentionMarkers(root);
                            updateSection(section.id, { content: root.innerHTML });
                        },
                    });

                    return;
                }
            }
        }
    }

    // ----- TAB: insert spaces -----
    if (e.key === "Tab") {
        if (isListItem) {

            // increase section level
            e.preventDefault();

            if (e.shiftKey) {
                const currentLevel = section?.level || 0;
                if (currentLevel === 0) {
                    // already at level 0, do nothing
                    return;
                }
                updateSection(section.id, { level: currentLevel - 1 });
                return;
            }


            const currentLevel = section?.level || 0;
            updateSection(section.id, { level: currentLevel + 1 });
            return;
        }
        e.preventDefault();
        const sel = window.getSelection();
        const range = sel.getRangeAt(0);
        const tabNode = document.createTextNode("\u00A0\u00A0\u00A0\u00A0");
        range.insertNode(tabNode);
        range.setStartAfter(tabNode);
        range.setEndAfter(tabNode);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
    };

    if (!isIsolated && e.key === 'ArrowUp') {
        if (isCaretAtStart(ref.current)) {
            e.preventDefault();
            e.stopPropagation();
            ignoreBlurRef.current = true;

            focusSection(editorRef, "prev", {
                fromId: section?.id,
                caret: "start",
            });
        };
        return;
    };

    if (!isIsolated && e.key === 'ArrowDown') {
        if (isCaretAtEnd(ref.current)) {
            e.preventDefault();
            e.stopPropagation();
            ignoreBlurRef.current = true;

            focusSection(editorRef, "next", {
                fromId: section?.id,
                caret: "end",
            });
        };
        return;
    };

    if (e.key === "@") {
        // Don't type '@' into the document; we™ll replace with a mention span
        e.preventDefault();
        e.stopPropagation();
        ignoreBlurRef.current = true;

        const root = ref.current;
        if (!root) return;

        const markerId = `mention-${Math.random().toString(16).slice(2)}`;

        // Insert marker at caret inside this section
        const markerEl = insertMentionMarkerAtCaret(root, markerId);
        if (!markerEl) return;

        const rect = getMarkerRect(markerEl);

        const openMenu = useMenuStore.getState().openRoot;
        openMenu("select-entity-menu", {
            type: "select-entity-menu",
            position: {
                x: rect?.left ?? 0,
                y: rect?.bottom ?? 0,
            },
            anchorRect: rect,
            onSelectEntity: (entity) => {
                if (!entity) {
                    return;
                }

                replaceMarkerWithMention(root, markerId, entity);
                // Replace marker with mention span and caret after it
                updateSection(section?.id, { content: root.innerHTML });


                // ensure mention relation is created (source = document, target = mentioned entity)
                const currentDocId = documentId || useDocumentsStore.getState().bySource?.[entityId]?.[0];
                if (currentDocId) {
                    let allMentions = useRelationsStore.getState().byTypeBySource?.mention?.[currentDocId] || [];
                    let mentionRels = allMentions?.map(rId => useRelationsStore.getState().byId[rId]) || [];
                    let alreadyMentioned = mentionRels.some(r => r.target === entity.id);
                    if (!alreadyMentioned) {
                        useRelationsStore.getState().create({
                            type: "mention",
                            source: currentDocId,
                            target: entity.id,
                        });
                    };
                }
            },
            onCancel: () => {
                removeAllMentionMarkers(root);
                updateSection(section.id, { content: root.innerHTML });
            },
        });

        return;
    }

}, [section, updateSection, insertSection, deleteSection, editorRef, isListItem, isIsolated, splitSection, entityId, documentId]);






/**
 * Scans all documents belonging to `entityId` for mention spans,
 * then reconciles the "mention" relations in the store:
 *  - any relation whose target is no longer mentioned anywhere is deleted
 *  - (creation is handled inline in the @ key handler)
 *
 * Only one mention relation per sourceâ†’target pair should exist.
 */
/**
 * Helper: extract all data-mention-id values from an HTML string.
 */
function collectMentionIdsFromHtml(parser, html, mentionedIds) {
    if (!html) return;
    const parsed = parser.parseFromString(`<body>${html}</body>`, 'text/html');
    const spans = parsed.querySelectorAll('span[data-mention-id]');
    for (const span of spans) {
        const mid = span.getAttribute('data-mention-id');
        if (mid) mentionedIds.add(mid);
    }
}

/**
 * Same as collectMentionIdsFromHtml but only collects document-type mentions.
 */
function collectDocMentionIdsFromHtml(parser, html, docMentionIds) {
    if (!html) return;
    const parsed = parser.parseFromString(`<body>${html}</body>`, 'text/html');
    const spans = parsed.querySelectorAll('span[data-mention-type="document"]');
    for (const span of spans) {
        const mid = span.getAttribute('data-mention-id');
        if (mid) docMentionIds.add(mid);
    }
}

/**
 * Collect document mention IDs from a markdown string.
 * Matches [[docId|Display Text]] syntax.
 */
function collectDocMentionIdsFromMarkdown(markdown, docMentionIds) {
    if (!markdown) return;
    const regex = /\[\[([^\]|]+)\|([^\]]*)\]\]/g;
    let match;
    while ((match = regex.exec(markdown)) !== null) {
        if (match[1]) docMentionIds.add(match[1]);
    }
}

/**
 * Reconcile entity-mention relations for a given document.
 * Scans the document's sections for @entity mentions (data-mention-id spans),
 * then reconciles the "mention" relations in the store where source = docId:
 *  - any relation whose target entity is no longer mentioned is deleted
 *  - (creation is handled inline in the @ key handler)
 *
 * Only one mention relation per source→target pair should exist.
 */
export function syncMentionRelations(docId) {
    if (!docId) return;

    const docsStore = useDocumentsStore.getState();
    const relsStore = useRelationsStore.getState();

    const doc = docsStore.byId?.[docId];
    if (!doc) return;

    // 1. Collect every mentioned entity ID across all sections of this document
    const mentionedIds = new Set();
    const parser = new DOMParser();

    if (doc.sections) {
        for (const section of doc.sections) {
            const html = section.content || section.items?.map(i => i.content).join('') || '';
            collectMentionIdsFromHtml(parser, html, mentionedIds);
        }
    }

    // 2. Get existing mention relations where this document is the source
    const existingRelIds = relsStore.byTypeBySource?.mention?.[docId] || [];

    // 3. Find stale relations whose target is an entity no longer mentioned
    //    (skip targets that are documents — those are handled by syncDocMentionRelations)
    const docIds = new Set(docsStore.allIds || []);
    const toDelete = [];
    for (const relId of existingRelIds) {
        const rel = relsStore.byId[relId];
        if (!rel || rel.deleted_at) continue;
        // Only reconcile entity-type targets here (skip document targets)
        if (docIds.has(rel.target)) continue;
        if (!mentionedIds.has(rel.target)) {
            toDelete.push(relId);
        }
    }

    // 4. Delete stale relations
    if (toDelete.length > 0) {
        relsStore.delete(toDelete);
    }
}

/**
 * Reconcile mention relations for a given document.
 * Scans the document's sections (HTML) and markdown for [[docId|...]] references,
 * then deletes any mention relations whose target is no longer referenced.
 */
export function syncDocMentionRelations(docId) {
    if (!docId) return;

    const docsStore = useDocumentsStore.getState();
    const relsStore = useRelationsStore.getState();

    const doc = docsStore.byId?.[docId];
    if (!doc) return;

    const referencedDocIds = new Set();
    const parser = new DOMParser();

    // Scan GWF sections
    if (doc.sections) {
        for (const section of doc.sections) {
            const html = section.content || section.items?.map(i => i.content).join('') || '';
            collectDocMentionIdsFromHtml(parser, html, referencedDocIds);
        }
    }

    // Scan markdown content
    if (doc.markdown) {
        collectDocMentionIdsFromMarkdown(doc.markdown, referencedDocIds);
    }

    // Get existing mention relations where this doc is the source
    const existingRelIds = relsStore.byTypeBySource?.["mention"]?.[docId] || [];

    const toDelete = [];
    for (const relId of existingRelIds) {
        const rel = relsStore.byId[relId];
        if (!rel || rel.deleted_at) continue;
        if (!referencedDocIds.has(rel.target)) {
            toDelete.push(relId);
        }
    }

    if (toDelete.length > 0) {
        relsStore.delete(toDelete);
    }
}


export const useContentBlur = (ref, ignoreBlurRef, section, updateSection, entityId, documentId) => useCallback((e) => {
    if (ignoreBlurRef.current) {
        ignoreBlurRef.current = false;
        return;
    };

    removeAllMentionMarkers(ref.current);
    removeAllDocMentionMarkers(ref.current);

    // Sanitize mention spans: strip application-managed inline styles
    // (background, color, cursor, etc.) so they don't get baked into
    // the persisted HTML.  Colours are re-applied live by
    // useMentionsOnSectionsChange whenever the section is rendered.
    let newContent = sanitizeMentionHtml(ref.current?.innerHTML || '');

    // Collapse consecutive zero-width spaces down to one
    newContent = newContent.replace(/\u200B{2,}/g, '\u200B');
    // Also normalise HTML entity form
    newContent = newContent.replace(/(&ZeroWidthSpace;|&#x200B;|&#8203;){2,}/gi, '\u200B');

    // Clear content that is only <br> tags (browser artifact in empty contentEditable)
    if (/^(<br\s*\/?>\s*)+$/i.test(newContent)) {
        newContent = '';
        ref.current.innerHTML = '';
    }
    if (newContent !== section.content) {
        updateSection(section.id, { ...section, content: newContent });
    };

    // reconcile mention relations after content changes
    // Determine the document ID: use the explicit prop, or look it up from the entity
    const currentDocId = documentId || useDocumentsStore.getState().bySource?.[entityId]?.[0];
    if (currentDocId) {
        syncMentionRelations(currentDocId);
        syncDocMentionRelations(currentDocId);
    }
}, [section, updateSection, entityId, documentId]);






export const useMoveSection = (documentId, pushHistory) => useCallback((dragId, overId, place = "before") => {
    const doc = useDocumentsStore.getState().byId[documentId];
    if (!doc) return false;

    const sections = Array.isArray(doc.sections) ? doc.sections : [];
    const from = sections.findIndex((s) => s.id === dragId);
    const to = sections.findIndex((s) => s.id === overId);
    if (from < 0 || to < 0) return false;
    if (dragId === overId) return false;

    const next = sections.slice();
    const [item] = next.splice(from, 1);

    // after removal, indices can shift
    let insertAt = to;
    if (from < to) insertAt = to - 1; // because we removed earlier element

    if (place === "after") insertAt = insertAt + 1;

    insertAt = Math.max(0, Math.min(insertAt, next.length));
    next.splice(insertAt, 0, item);

    useDocumentsStore.getState().update(documentId, { sections: next });

    let oldSections = [...(doc.sections || [])];

    pushHistory({
        type: 'Move Section',
        undo: () => {
            useDocumentsStore.getState().update(documentId, { sections: oldSections });
        },
        redo: () => {
            useDocumentsStore.getState().update(documentId, { sections: next });
        }
    })


    return true;
}, [documentId, pushHistory]);














export const useContentMouseUp = (ref, ignoreBlurRef, entityId) => useCallback((e) => {
    // determine if mouse up inside an entity mention
    const mention = findMentionFromEvent(e);
    if (mention) {
        if (e.button === 0) {
            // left click: select mention
            // Could add selection logic here if needed
        }
        // Note: Right-click handling moved to useContentContextMenu
    }
}, [entityId]);

/**
 * Handle double-click on mentions:
 * - Document mentions → navigate to the target document in the workspace
 * - Entity mentions → open the entity in the properties sidebar
 */
export const useContentDoubleClick = (ref, entityId, layoutIndex) => useCallback((e) => {
    // Double-click on a document mention → navigate to that document
    const docMention = findDocMentionFromEvent(e);
    if (docMention && e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        // Collapse any word selection the browser made
        window.getSelection?.()?.collapseToStart?.();
        navigateToDocInWorkspace(docMention.id, layoutIndex);
        return;
    }

    // Double-click on an entity mention → open properties sidebar
    const mention = findMentionFromEvent(e);
    if (mention && mention.type !== 'document' && e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        window.getSelection?.()?.collapseToStart?.();

        // update the recently opened 
        const next = [
            mention.id,
            ...(useStateStore.getState().state.layouts?.[layoutIndex]?.recentlyOpened?.filter(id => id !== mention.id) || [])
        ];
    
        useStateStore.getState().updateLayout(layoutIndex, { entityId: mention?.id, recentlyOpened: next });
        return;
    }
}, [entityId, layoutIndex]);

export const useContentContextMenu = (ref, ignoreBlurRef, entityId, layoutIndex) => useCallback((e) => {
    // Check if context menu was triggered on a document mention
    const docMention = findDocMentionFromEvent(e);
    if (docMention) {
        e.preventDefault();

        const docsStore = useDocumentsStore.getState();
        const targetDoc = docsStore.byId?.[docMention.id];

        useMenuStore.getState().openRoot('gwf-mention-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Go to Document', icon: 'open_in_new', action: () => {
                        navigateToDocInWorkspace(docMention.id, layoutIndex);
                        useMenuStore.getState().closeGroup('gwf-mention-menu');
                    }},
                    { label: 'Copy Document Title', icon: 'content_copy', action: () => {
                        navigator.clipboard?.writeText?.(targetDoc?.title || 'Untitled');
                        useMenuStore.getState().closeGroup('gwf-mention-menu');
                    }},
                ]},
                { options: [
                    { label: 'Remove Mention', icon: 'link_off', color: 'salmon', action: () => {
                        // Replace mention span with its text content
                        const text = document.createTextNode(docMention.el.textContent);
                        docMention.el.parentNode?.replaceChild(text, docMention.el);
                        // Persist
                        const editable = text.parentElement?.closest?.('[contenteditable="true"][data-section-id]')
                                       || text.parentElement?.closest?.('[contenteditable]');
                        if (editable) {
                            editable.dispatchEvent(new Event("input", { bubbles: true }));
                        }
                        useMenuStore.getState().closeGroup('gwf-mention-menu');
                    }},
                ]},
            ]
        });
        return;
    }

    // Check if context menu was triggered on an entity mention
    const mention = findMentionFromEvent(e);
    if (mention && mention.type !== 'document') {
        e.preventDefault();
        useMenuStore.getState().openRoot('gwf-mention-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Properties', icon: 'info', action: () => {
                        useStateStore.getState().update({ openedId: mention.id });
                        useMenuStore.getState().closeGroup('gwf-mention-menu');
                    }}
                ]},
                { options: [
                    { label: 'Remove Mention', icon: 'link_off', color: 'salmon', action: () => {
                        const text = document.createTextNode(mention.el.textContent);
                        mention.el.parentNode?.replaceChild(text, mention.el);
                        const editable = text.parentElement?.closest?.('[contenteditable="true"][data-section-id]')
                                       || text.parentElement?.closest?.('[contenteditable]');
                        if (editable) {
                            editable.dispatchEvent(new Event('input', { bubbles: true }));
                        }
                        useMenuStore.getState().closeGroup('gwf-mention-menu');
                    }}
                ]}
            ]
        });
        return;
    }
    
    // Prevent default context menu for non-mention areas
    e.preventDefault();
}, [layoutIndex]);






