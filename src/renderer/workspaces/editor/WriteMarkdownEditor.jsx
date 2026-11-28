


import React, { useEffect, useRef, useCallback, useMemo } from "react";
import { EditorView } from "@codemirror/view";
import { EditorState, StateEffect, Prec, Annotation } from "@codemirror/state";

// Annotation used to mark transactions that come from remote/CRDT sync so the
// updateListener can skip them and avoid re-sending changes back to Yjs.
const remoteAnnotation = Annotation.define();
import { markdown } from "@codemirror/lang-markdown";
import { historyKeymap, insertTab, indentWithTab, insertNewlineAndIndent } from "@codemirror/commands";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { searchKeymap } from "@codemirror/search";
import { keymap } from "@codemirror/view";
import { placeholder } from "@codemirror/view";
import { indentUnit } from "@codemirror/language";
import { useHistory } from "../../utils/history";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { createMarkdownTheme } from "./utils/markdownTheme";
import { createMentionExtensions } from "./utils/mentionExtensions";
import { createDocMentionExtensions, docMentionCompletions } from "./utils/docMentionExtensions";
import { useCollaborativeMarkdown } from "./utils/useMarkdownYjs.jsx";

import './utils/codemirror.css';
import { useStateStore } from "../../stores/useStateStore";
import { createMarkdownHidingExtensions, createMarkdownHidingWithIndicators, createMarkdownHidingWithOptions } from "./utils/markdownHiding";





export const WriteMarkdownEditor = ({ 
  doc, 
  colors, 
  updateMarkdown, 
  layoutIndex, 
  entityId, 
  editorRef,
  markdownHiding = { enabled: true }
}) => {
  const containerRef = useRef(null);
  const viewRef = useRef(null);
  const { pushHistory } = useHistory();

  const appFont = useStateStore((s) => s.state?.ui?.fontFamily || 'Rajdhani');
  
  // Get entities for mention autocomplete
  const entities = useEntitiesStore(s => s.byId);
  const allEntityIds = useEntitiesStore(s => s.allIds);

  // Note: document data for doc-mention completions/decorations is read
  // from the store at call-time (inside docMentionCompletions and
  // createDocMentionExtensions) to avoid unstable references that would
  // cause the editor to be destroyed/recreated on every keystroke.

  // Use collaborative markdown hook
  const { content, updateContent, isReady } = useCollaborativeMarkdown(
    doc?.id,
    doc?.markdown || ""
  );

  // Stable reference to document ID for use inside stable callbacks
  const entityIdRef = useRef(entityId);
  entityIdRef.current = entityId;

  // Stable reference to doc.id (the markdown document ID, distinct from entityId)
  const docIdRef = useRef(doc?.id);
  docIdRef.current = doc?.id;

  // Stable reference to content update function (local state + store, not Yjs)
  const contentUpdateRef = useRef();
  contentUpdateRef.current = updateContent;

  // Stable reference to updateMarkdown function
  const updateMarkdownRef = useRef();
  updateMarkdownRef.current = updateMarkdown;

  // Stable reference to pushHistory function
  const pushHistoryRef = useRef();
  pushHistoryRef.current = pushHistory;

  // Debounced history tracking
  const historyTimeoutRef = useRef(null);
  const lastHistoryContentRef = useRef('');

  // Handle content updates from CodeMirror - use stable callback
  // Note: Yjs sync is done via applyDelta in the updateListener; this only handles
  // local state/store sync, parent callback, and history tracking.
  const handleContentChange = useCallback((newContent, transaction) => {
    if (!transaction?.docChanged) return;
    
    // Sync local React state and document store immediately
    contentUpdateRef.current?.(newContent);

    // Notify parent of new content for immediate UI updates
    updateMarkdownRef.current?.(newContent);

    // Debounced history push - only push after user stops typing for 1 second
    const oldContent = transaction.startState.doc.toString();
    
    // Clear any existing timeout
    if (historyTimeoutRef.current) {
      clearTimeout(historyTimeoutRef.current);
    }
    
    // Only set up new timeout if content actually changed
    if (oldContent !== newContent) {
      historyTimeoutRef.current = setTimeout(() => {
        // Check if content is meaningfully different from last history entry
        if (lastHistoryContentRef.current !== newContent) {
          
          const historyOldContent = lastHistoryContentRef.current;
          
          pushHistoryRef.current?.({
            type: 'markdown-edit',
            undo: () => {
              if (viewRef.current) {
                const view = viewRef.current;
                view.dispatch({
                  changes: { from: 0, to: view.state.doc.length, insert: historyOldContent },
                  annotations: [remoteAnnotation.of(true)],
                });
                lastHistoryContentRef.current = historyOldContent;
              }
            },
            redo: () => {
              if (viewRef.current) {
                const view = viewRef.current;
                view.dispatch({
                  changes: { from: 0, to: view.state.doc.length, insert: newContent },
                  annotations: [remoteAnnotation.of(true)],
                });
                lastHistoryContentRef.current = newContent;
              }
            }
          });
          
          // Update our tracking
          lastHistoryContentRef.current = newContent;
        } else {
        }
      }, 1000); // 1 second delay
    }
  }, []); // Empty dependencies - use refs for dynamic values

  // Initialize last history content when editor is ready
  useEffect(() => {
    if (isReady) {
      lastHistoryContentRef.current = content || '';
    }
  }, [isReady]);

  // Clean up timeout on unmount
  useEffect(() => {
    return () => {
      if (historyTimeoutRef.current) {
        clearTimeout(historyTimeoutRef.current);
      }
    };
  }, []);

  // Create custom theme based on app colors - memoize with stable dependencies
  const customTheme = useMemo(() => {
    const fontSize = doc?.format?.fontSize || 14;
    return createMarkdownTheme(colors, fontSize);
  }, [colors, doc?.format?.fontSize]);

  // Create the doc-mention completion source — only depends on doc id (stable)
  // Reads docsById/allDocIds from the store at invocation time
  const docCompletionSource = useMemo(() => {
    return docMentionCompletions(doc?.id);
  }, [doc?.id]);

  // Create mention extensions - includes merged autocompletion for both @mentions and [[doc mentions
  const mentionExtensions = useMemo(() => {
    return createMentionExtensions(entities, allEntityIds, [docCompletionSource], doc?.id);
  }, [entities, allEntityIds, docCompletionSource, doc?.id]);

  // Create document mention decoration extensions — stable per layoutIndex
  const docMentionExtensions = useMemo(() => {
    return createDocMentionExtensions(layoutIndex);
  }, [layoutIndex]);

  // Create markdown hiding extensions - re-enabled with stable dependencies
  const markdownHidingExtensions = useMemo(() => {
    if (!markdownHiding?.enabled) {
      return [];
    }
    
    switch (markdownHiding.mode) {
      case 'indicators':
        return createMarkdownHidingWithIndicators();
      case 'custom':
        return createMarkdownHidingWithOptions(markdownHiding.options || {});
      case 'hide':
      default:
        return createMarkdownHidingExtensions();
    }
  }, [markdownHiding?.enabled, markdownHiding?.mode]); // Stable dependencies

  // Create editor extensions - stable array that doesn't cause re-initialization
  const extensions = useMemo(() => {
    // Custom Enter key handler for consistent list behavior
    const customEnterHandler = (view) => {
      const { state } = view;
      const { selection } = state;
      const pos = selection.main.head;
      const line = state.doc.lineAt(pos);
      const lineText = line.text;
      
      // Check if we're in a list item, specifically targeting - items
      const listMatch = lineText.match(/^(\s*)([-*+])(\s+)(\[[ x]\])?(\s*)(.*)/);
      
      if (listMatch && listMatch[2] === '-') {
        // This is a dash list item - handle it specially to prevent extra lines
        const [, indent, marker, spacesAfterMarker, checkbox, spacesAfterCheckbox, content] = listMatch;
        
        // If cursor is at the end of the line or in the content area
        const cursorInContent = pos >= line.from + indent.length + marker.length + spacesAfterMarker.length;
        
        if (cursorInContent) {
          const newListPrefix = checkbox 
            ? `${indent}${marker}${spacesAfterMarker}${checkbox}${spacesAfterCheckbox}`
            : `${indent}${marker}${spacesAfterMarker}`;
          
          view.dispatch({
            changes: {
              from: pos,
              insert: `\n${newListPrefix}`
            },
            selection: {
              anchor: pos + 1 + newListPrefix.length
            }
          });
          
          return true; // Prevent default behavior
        }
      }
      
      // For other cases (*, +, or non-list), let default behavior handle it
      return false;
    };

    const customKeymap = Prec.highest(keymap.of([
      {
        key: "Enter",
        run: customEnterHandler
      }
    ]));

    const extensionList = [
      // Put the custom Enter handler in its own keymap with highest priority
      customKeymap,
      markdown(),
      customTheme,
      mentionExtensions,
      docMentionExtensions,
      ...markdownHidingExtensions,
      indentUnit.of("    "), // 4 spaces for tab indentation
      placeholder("Start typing..."),
      // Note: autocompletion() is included in mentionExtensions, so don't duplicate it here
      EditorView.lineWrapping,
      keymap.of([
        indentWithTab, // Handle Tab key for indentation instead of focus
        ...completionKeymap,
        ...searchKeymap,
        // Disable built-in history shortcuts since we use custom history
        ...historyKeymap.filter(binding => 
          !['Mod-z', 'Mod-y', 'Mod-Shift-z'].includes(binding.key)
        ),
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !update.transactions.some(tr => tr.annotation(remoteAnnotation))) {
          // Extract precise CodeMirror deltas and apply them to Y.Text directly.
          // This is the correct CRDT approach: each operation is a minimal, position-accurate
          // insert/delete that Yjs can merge with concurrent operations from other users.
          const changes = [];
          update.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
            changes.push({ from: fromA, to: toA, insert: inserted.toString() });
          });
          if (docIdRef.current) {
            window.api?.documents?.applyDelta?.(docIdRef.current, changes);
          }

          // History tracking and parent update (deferred so layout is settled)
          requestAnimationFrame(() => {
            const newContent = update.state.doc.toString();
            handleContentChange(newContent, update.transactions[0]);
          });
        }
      })
    ];
    
    return extensionList;
  }, [customTheme, mentionExtensions, docMentionExtensions, markdownHidingExtensions, handleContentChange]);

  // Initialize CodeMirror once and avoid re-initialization
  useEffect(() => {
    if (!containerRef.current || !isReady) return;

    // Clean up existing editor first
    if (viewRef.current) {
      viewRef.current.destroy();
      viewRef.current = null;
    }

    const state = EditorState.create({
      doc: content,
      extensions
    });

    const view = new EditorView({
      state,
      parent: containerRef.current
    });

    viewRef.current = view;
    
    // Expose to parent component
    if (editorRef) {
      editorRef.current = view;
    }

    return () => {
      if (viewRef.current) {
        viewRef.current.destroy();
        viewRef.current = null;
      }
    };
  }, [isReady, extensions]); // Re-add extensions dependency but avoid reconfigure

  // Handle content updates without recreating the editor.
  // Uses a minimal diff (common prefix + suffix) so CodeMirror can correctly
  // map user B's cursor through the change rather than resetting it.
  useEffect(() => {
    if (!viewRef.current) return;

    const view = viewRef.current;
    const current = view.state.doc.toString();

    if (current === content) return;

    // Find the smallest change region
    let from = 0;
    const minLen = Math.min(current.length, content.length);
    while (from < minLen && current[from] === content[from]) from++;

    let oldTo = current.length;
    let newTo = content.length;
    while (oldTo > from && newTo > from && current[oldTo - 1] === content[newTo - 1]) {
      oldTo--;
      newTo--;
    }

    view.dispatch({
      changes: { from, to: oldTo, insert: content.slice(from, newTo) },
      annotations: [remoteAnnotation.of(true)],
    });
  }, [content]);

  // Show loading state
  if (!isReady) {
    return (
      <div 
        style={{ 
          width: '100%', 
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: colors?.foreground || '#666',
          fontSize: colors?.fontSize || 14,
        }}
      >
        Loading editor...
      </div>
    );
  }

  return (
    <div 
      ref={containerRef}
      style={{ 
        width: '100%', 
        height: '100%',
        color: colors?.text_dark,
        fontSize: doc?.format?.fontSize || 14,
        fontFamily: doc?.format?.fontFamily || appFont,
        borderLeftColor: colors?.text_dark,
        flexGrow: 1,
        overflow: 'hidden auto',
        scrollbarWidth: 'thin',
        cursor: 'text'
      }}
    />
  );
};