import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { StateField, StateEffect } from "@codemirror/state";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useDocumentsStore } from "../../../stores/useDocumentsStore";
import { useRelationsStore } from "../../../stores/useRelationsStore";
import { editModeField, focusEffect } from "./mentionExtensions";
import { navigateToDocInWorkspace } from "./hooks";

// ---------------------------------------------------------------------------
// Regex for [[docId|Display Text]]
// ---------------------------------------------------------------------------
const DOC_MENTION_REGEX = /\[\[([^\]|]+)\|([^\]]*)\]\]/g;

/**
 * Parse document mention syntax: [[docId|Display Text]]
 */
function parseDocMentions(text, documents) {
  const mentions = [];
  DOC_MENTION_REGEX.lastIndex = 0;
  let match;

  while ((match = DOC_MENTION_REGEX.exec(text)) !== null) {
    const [fullMatch, docId, displayText] = match;
    const doc = documents?.[docId];

    mentions.push({
      type: "doc-mention",
      from: match.index,
      to: match.index + fullMatch.length,
      docId,
      displayText: displayText || doc?.title || "Untitled",
      doc,
      fullMatch,
    });
  }

  return mentions;
}

// ---------------------------------------------------------------------------
// Widget for rendering document mentions in non-edit lines
// ---------------------------------------------------------------------------
class DocMentionWidget extends WidgetType {
  constructor(docId, displayText, doc, layoutIndex) {
    super();
    this.docId = docId;
    this.displayText = displayText;
    this.doc = doc;
    this.layoutIndex = layoutIndex ?? 0;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-doc-mention-widget";
    span.textContent = this.displayText;
    span.title = `Document: ${this.displayText}`;

    // Double-click: navigate to the document in the workspace
    span.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      navigateToDocInWorkspace(this.docId, this.layoutIndex);
    });

    // Right-click context menu
    span.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const docsStore = useDocumentsStore.getState();
      const targetDoc = docsStore.byId?.[this.docId];

      useMenuStore.getState().openRoot("md-doc-mention-menu", {
        type: "custom-menu",
        position: { x: e.clientX, y: e.clientY },
        sections: [
          {
            bottomBorder: true,
            options: [
              {
                label: "Go to Document",
                icon: "open_in_new",
                action: () => {
                  navigateToDocInWorkspace(this.docId, this.layoutIndex);
                  useMenuStore.getState().closeGroup("md-doc-mention-menu");
                },
              },
              {
                label: "Copy Document Title",
                icon: "content_copy",
                action: () => {
                  navigator.clipboard?.writeText?.(targetDoc?.title || "Untitled");
                  useMenuStore.getState().closeGroup("md-doc-mention-menu");
                },
              },
            ],
          },
        ],
      });
    });

    return span;
  }

  eq(other) {
    return (
      other instanceof DocMentionWidget &&
      other.docId === this.docId &&
      other.displayText === this.displayText &&
      other.layoutIndex === this.layoutIndex
    );
  }
}

// ---------------------------------------------------------------------------
// Effect for refreshing documents data
// ---------------------------------------------------------------------------
const docEntitiesEffect = StateEffect.define();

// ---------------------------------------------------------------------------
// Decoration field for document mentions
// Reuses editModeField from mentionExtensions (shared focus/cursor tracking)
// ---------------------------------------------------------------------------
function createDocMentionDecorations(state, documents) {
  const decorations = [];
  const editModeState = state.field(editModeField);
  const editModeLines = editModeState.editLines;
  const layoutIndex = state.layoutIndex ?? 0;

  for (let lineNum = 1; lineNum <= state.doc.lines; lineNum++) {
    const line = state.doc.line(lineNum);
    const lineText = line.text;
    const isEditMode = editModeLines.has(lineNum);
    const docMentions = parseDocMentions(lineText, documents);

    if (!isEditMode) {
      for (const dm of docMentions) {
        const widget = new DocMentionWidget(dm.docId, dm.displayText, dm.doc, layoutIndex);
        decorations.push(
          Decoration.replace({ widget, inclusive: false }).range(
            line.from + dm.from,
            line.from + dm.to
          )
        );
      }
    } else {
      for (const dm of docMentions) {
        decorations.push(
          Decoration.mark({ class: "cm-doc-mention-raw" }).range(
            line.from + dm.from,
            line.from + dm.to
          )
        );
      }
    }
  }

  return Decoration.set(decorations);
}

const docMentionDecorationsField = StateField.define({
  create(state) {
    const documents = state.documents || {};
    return createDocMentionDecorations(state, documents);
  },
  update(decorations, tr) {
    const needsUpdate =
      tr.docChanged ||
      tr.selection ||
      tr.effects.some((e) => e.is(focusEffect)) ||
      tr.effects.some((e) => e.is(docEntitiesEffect));

    if (needsUpdate) {
      const documents = tr.state.documents || {};
      return createDocMentionDecorations(tr.state, documents);
    }
    return decorations.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ---------------------------------------------------------------------------
// Autocomplete source: triggered by [[
// Reads documents from the store at invocation time so the returned function
// is a stable reference that won't change when store data updates.
// ---------------------------------------------------------------------------
export function docMentionCompletions(currentDocId) {
  return (context) => {
    // Look for [[ pattern before cursor
    const word = context.matchBefore(/\[\[[^\]|]*/);
    if (!word && !context.explicit) return null;
    if (!word) return null;

    // Read fresh data from the store each time completions are requested
    const { byId: documents, allIds: allDocIds } = useDocumentsStore.getState();

    const from = word.from;
    const query = word.text.slice(2); // Remove [[ prefix

    const filtered = allDocIds
      .map((id) => documents[id])
      .filter((doc) => {
        if (!doc || !doc.title || doc.deleted_at) return false;
        if (doc.id === currentDocId) return false; // Don't self-link
        if (!query) return true;
        return doc.title.toLowerCase().includes(query.toLowerCase());
      })
      .slice(0, 15);

    if (filtered.length === 0) return null;

    return {
      from,
      options: filtered.map((doc) => ({
        label: `[[${doc.title}`,
        displayLabel: doc.title,
        type: "text",
        detail: "Document",
        apply: (view, completion, from, to) => {
          const mentionText = `[[${doc.id}|${doc.title}]]`;
          view.dispatch({
            changes: { from, to, insert: mentionText },
            selection: { anchor: from + mentionText.length },
          });

          // Create mention relation
          if (currentDocId && doc.id !== currentDocId) {
            const relsStore = useRelationsStore.getState();
            const existingRelIds =
              relsStore.byTypeBySource?.["mention"]?.[currentDocId] || [];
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
      })),
      validFor: /^\[\[[^\]|]*$/,
    };
  };
}

// ---------------------------------------------------------------------------
// Public: create document-mention CodeMirror extensions
// Only provides decorations + a documents-data listener.
// Reads documents from the store at call-time so the returned array is stable.
// Autocompletion is handled by mentionExtensions (pass docMentionCompletions
// as an extraCompletionSource).
// ---------------------------------------------------------------------------
export function createDocMentionExtensions(layoutIndex = 0) {
  return [
    docMentionDecorationsField,

    // Inject documents and layoutIndex into state for decoration updates
    EditorView.updateListener.of((update) => {
      const documents = useDocumentsStore.getState().byId || {};
      const hadDocs = !!update.startState.documents;
      const hasDocs = Object.keys(documents).length > 0;

      update.state.documents = documents;
      update.state.layoutIndex = layoutIndex;

      if (!hadDocs && hasDocs) {
        update.view.dispatch({
          effects: docEntitiesEffect.of(documents),
        });
      }
    }),
  ];
}
