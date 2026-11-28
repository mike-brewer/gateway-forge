import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { StateField, StateEffect } from "@codemirror/state";
import { autocompletion, startCompletion } from "@codemirror/autocomplete";
import { useStateStore } from "../../../stores/useStateStore";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useRelationsStore } from "../../../stores/useRelationsStore";

/**
 * Widget that displays a mention as a visual block
 */
class MentionWidget extends WidgetType {
  constructor(mentionId, displayText, entity) {
    super();
    this.mentionId = mentionId;
    this.displayText = displayText;
    this.entity = entity;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-mention-widget";
    span.textContent = this.displayText;
    span.title = `Mention: ${this.displayText}`;
    
    // Add click handler to enter edit mode for this line
    span.addEventListener("click", (e) => {
      e.preventDefault();
      // TODO: Trigger edit mode for this line
    });

    // Double-click: open entity in properties sidebar
    span.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      useStateStore.getState().update({ openedId: this.mentionId });
    });

    span.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      useMenuStore.getState().openRoot('md-mention-menu', {
        type: 'custom-menu',
        position: { x: e.clientX, y: e.clientY },
        sections: [
          { bottomBorder: true, options: [
            { label: 'Properties', icon: 'info', action: () => {
              useStateStore.getState().update({ openedId: this.mentionId });
              useMenuStore.getState().closeGroup('md-mention-menu');
            }}
          ]},
          { options: [
            { label: 'Remove Mention', icon: 'link_off', color: 'salmon', action: () => {
              // Replace the [mention:id](text) syntax with just the display text
              const view = span.cmView?.view;
              if (view) {
                // Find the decoration range that contains this widget
                const pos = view.posAtDOM(span);
                const line = view.state.doc.lineAt(pos);
                const lineText = line.text;
                // Find the mention syntax in the line text
                const mentionRegex = new RegExp(`\\[mention:${this.mentionId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]\\(([^)]*)\\)`);
                const match = mentionRegex.exec(lineText);
                if (match) {
                  const from = line.from + match.index;
                  const to = from + match[0].length;
                  view.dispatch({ changes: { from, to, insert: match[1] } });
                }
              }
              useMenuStore.getState().closeGroup('md-mention-menu');
            }}
          ]}
        ]
      })
    })
    
    return span;
  }

  eq(other) {
    return other instanceof MentionWidget && 
           other.mentionId === this.mentionId &&
           other.displayText === this.displayText;
  }
}

/**
 * Widget that displays a hashtag as a visual block
 */
class HashtagWidget extends WidgetType {
  constructor(tagText) {
    super();
    this.tagText = tagText;
  }

  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-hashtag-widget";
    span.textContent = this.tagText;
    span.title = `Tag: ${this.tagText}`;
    
    // Add click handler for hashtag functionality
    span.addEventListener("click", (e) => {
      e.preventDefault();
    });
    
    return span;
  }

  eq(other) {
    return other instanceof HashtagWidget && 
           other.tagText === this.tagText;
  }
}

/**
 * Parse mention syntax: [mention:id](displayText)
 */
function parseMentions(text, entities) {
  const mentions = [];
  const mentionRegex = /\[mention:([^\]]+)\]\(([^)]+)\)/g;
  let match;
  
  while ((match = mentionRegex.exec(text)) !== null) {
    const [fullMatch, mentionId, displayText] = match;
    const entity = entities[mentionId];
    
    mentions.push({
      type: 'mention',
      from: match.index,
      to: match.index + fullMatch.length,
      mentionId,
      displayText,
      entity,
      fullMatch
    });
  }
  
  return mentions;
}

/**
 * Parse hashtag syntax: #tag or #tag/subtag
 */
function parseHashtags(text) {
  const hashtags = [];
  const hashtagRegex = /#[a-zA-Z0-9_]+(?:\/[a-zA-Z0-9_]+)*/g;
  let match;
  
  while ((match = hashtagRegex.exec(text)) !== null) {
    const [fullMatch] = match;
    
    hashtags.push({
      type: 'hashtag',
      from: match.index,
      to: match.index + fullMatch.length,
      tagText: fullMatch,
      fullMatch
    });
  }
  
  return hashtags;
}

/**
 * Widget that displays a header without the markdown syntax
 */
class HeaderWidget extends WidgetType {
  constructor(level, text) {
    super();
    this.level = level; // 1-6 for h1-h6
    this.text = text;
  }

  toDOM() {
    const element = document.createElement(`h${this.level}`);
    element.className = `cm-header-widget cm-h${this.level}`;
    element.textContent = this.text;
    
    return element;
  }

  eq(other) {
    return other instanceof HeaderWidget && 
           other.level === this.level &&
           other.text === this.text;
  }

  get estimatedHeight() {
    // Provide height estimates based on header level
    const heights = { 1: 40, 2: 32, 3: 28, 4: 24, 5: 20, 6: 18 };
    return heights[this.level] || 20;
  }
}

/**
 * Parse markdown headers: # Header 1, ## Header 2, etc.
 */
function parseHeaders(text) {
  const headers = [];
  const headerRegex = /^(#{1,6})\s+(.+)$/gm;
  let match;
  
  while ((match = headerRegex.exec(text)) !== null) {
    const [fullMatch, hashes, headerText] = match;
    const level = hashes.length;
    
    headers.push({
      type: 'header',
      from: match.index,
      to: match.index + fullMatch.length,
      level: level,
      text: headerText.trim(),
      fullMatch
    });
  }
  
  return headers;
}

/**
 * State field that tracks which lines should show visual mentions vs raw text
 */
export const editModeField = StateField.define({
  create() {
    return { editLines: new Set(), hasFocus: true }; // Track lines and focus state
  },
  
  update(value, tr) {
    let newEditLines = new Set(value.editLines);
    let hasFocus = value.hasFocus;
   
    
    // Handle focus change events
    for (const effect of tr.effects) {
      if (effect.is(focusEffect)) {
        hasFocus = effect.value;
        if (!hasFocus) {
          // Clear all edit modes when losing focus
          newEditLines.clear();
        }
      }
    }
    
    // When cursor moves and editor has focus, determine if we should enter/exit edit mode
    if (tr.selection && hasFocus) {
      const cursorLine = tr.state.doc.lineAt(tr.selection.main.head).number;
      
      // Add current line to edit mode
      newEditLines.add(cursorLine);
      
      // Remove other lines from edit mode (single line edit mode)
      for (const lineNum of newEditLines) {
        if (lineNum !== cursorLine) {
          newEditLines.delete(lineNum);
        }
      }
    }
    
    const result = { editLines: newEditLines, hasFocus };
    
    return result;
  }
});

// Effect for focus changes
export const focusEffect = StateEffect.define();

// Effect for entities changes
const entitiesEffect = StateEffect.define();

/**
 * Creates decorations for mentions, hashtags, and headers based on edit mode
 */
function createMentionDecorations(state, entities) {
  const decorations = [];
  const editModeState = state.field(editModeField);
  const editModeLines = editModeState.editLines;
  
  
  for (let lineNum = 1; lineNum <= state.doc.lines; lineNum++) {
    const line = state.doc.line(lineNum);
    const lineText = line.text;
    const isEditMode = editModeLines.has(lineNum);
    
    if (!isEditMode) {
      // Show visual widgets for mentions, hashtags, and headers
      const mentions = parseMentions(lineText, entities);
      const hashtags = parseHashtags(lineText);
      const headers = parseHeaders(lineText);
      
      // Combine and sort by position to avoid overlapping decorations
      const allDecorations = [...mentions, ...hashtags, ...headers].sort((a, b) => a.from - b.from);
      
      for (const decoration of allDecorations) {
        let widget;
        
        if (decoration.type === 'mention') {
          widget = new MentionWidget(
            decoration.mentionId,
            decoration.displayText,
            decoration.entity
          );
        } else if (decoration.type === 'hashtag') {
          widget = new HashtagWidget(decoration.tagText);
        } else if (decoration.type === 'header') {
          widget = new HeaderWidget(decoration.level, decoration.text);
        }
        
        if (widget) {
          decorations.push(
            Decoration.replace({
              widget,
              inclusive: false,
            }).range(line.from + decoration.from, line.from + decoration.to)
          );
        }
      }
    } else {
      // Show raw text with special styling for mentions, hashtags, and headers
      const mentions = parseMentions(lineText, entities);
      const hashtags = parseHashtags(lineText);
      const headers = parseHeaders(lineText);
      
      for (const mention of mentions) {
        decorations.push(
          Decoration.mark({
            class: "cm-mention-raw"
          }).range(line.from + mention.from, line.from + mention.to)
        );
      }
      
      for (const hashtag of hashtags) {
        decorations.push(
          Decoration.mark({
            class: "cm-hashtag-raw"
          }).range(line.from + hashtag.from, line.from + hashtag.to)
        );
      }
      
      for (const header of headers) {
        decorations.push(
          Decoration.mark({
            class: "cm-header-raw"
          }).range(line.from + header.from, line.from + header.to)
        );
      }
    }
  }
  
  return Decoration.set(decorations);
}

/**
 * Decoration field for mentions and hashtags
 */
const mentionDecorationsField = StateField.define({
  create(state) {
    // Create decorations for initial content - entities might not be available yet
    const entities = state.entities || {};
    return createMentionDecorations(state, entities);
  },
  
  update(decorations, tr) {
    // Check if we need to update decorations
    const needsUpdate = tr.docChanged || 
                       tr.selection || 
                       tr.effects.some(e => e.is(focusEffect)) ||
                       tr.effects.some(e => e.is(entitiesEffect)); // Also update when entities change!
    
    if (needsUpdate) { 
      // Get entities from the view's stored entities
      const entities = tr.state.entities || {};
      return createMentionDecorations(tr.state, entities);
    }
    return decorations.map(tr.changes);
  },
  
  provide: f => EditorView.decorations.from(f)
});

/**
 * Mention autocomplete source - following CodeMirror documentation patterns
 */
function mentionCompletions(entities, allEntityIds, docId) {
  
  return (context) => {
    
    // Use matchBefore to find @ pattern (as recommended in docs)
    let word = context.matchBefore(/@\w*/);
    
    // If no match and not explicit, return null
    if (!word && !context.explicit) {
      return null;
    }
    
    // If we have a word match, use it; otherwise start from current position for explicit completion
    let from = word ? word.from : context.pos;
    let query = word ? word.text.slice(1) : ''; // Remove @ prefix
    
    
    // Filter entities by query
    const filteredEntities = allEntityIds
      .map(id => entities[id])
      .filter(entity => {
        if (!entity || !entity.name) return false;
        if (query === '') return true; // Show all entities if no query
        return entity.name.toLowerCase().includes(query.toLowerCase());
      })
      .slice(0, 10); // Limit to 10 results
    
    
    if (filteredEntities.length === 0) {
      return null;
    }
    
    const result = {
      from: from,
      options: filteredEntities.map(entity => ({
        label: `@${entity.name}`,
        type: "variable",
        detail: entity.type || 'Entity',
        info: entity.description || '',
        apply: (view, completion, from, to) => {
          // Replace @query with [mention:id](name)
          const mentionText = `[mention:${entity.id}](${entity.name})`;
          view.dispatch({
            changes: { from, to, insert: mentionText },
            selection: { anchor: from + mentionText.length }
          });

          // Create mention relation (document → entity)
          if (docId) {
            const relsStore = useRelationsStore.getState();
            const existingRelIds = relsStore.byTypeBySource?.["mention"]?.[docId] || [];
            const alreadyLinked = existingRelIds.some(
              (rId) => relsStore.byId[rId]?.target === entity.id
            );
            if (!alreadyLinked) {
              relsStore.create({
                type: "mention",
                source: docId,
                target: entity.id,
              });
            }
          }
        }
      })),
      validFor: /^@\w*$/ // Keep completions valid as long as we have @word pattern
    };
    
    return result;
  };
}

/**
 * Create mention-related extensions
 * @param {object} entities - entities byId
 * @param {string[]} allEntityIds
 * @param {Function[]} [extraCompletionSources] - additional autocomplete sources to merge
 * @param {string} [docId] - the document ID for creating mention relations
 */
export function createMentionExtensions(entities, allEntityIds, extraCompletionSources = [], docId = null) {
  return [
    editModeField,
    mentionDecorationsField,
    
    // Store entities in state for decoration updates and trigger decoration refresh
    EditorView.updateListener.of((update) => {
      const hadEntities = !!update.startState.entities;
      const hasEntities = Object.keys(entities || {}).length > 0;
      
      // Set entities on state
      update.state.entities = entities;
      
      // If entities just became available for the first time, trigger decoration update
      if (!hadEntities && hasEntities) {
        update.view.dispatch({
          effects: entitiesEffect.of(entities)
        });
      }
    }),
    
    // Mention autocomplete (includes both entity @mentions and any extra sources like [[doc mentions)
    autocompletion({
      override: [mentionCompletions(entities, allEntityIds, docId), ...extraCompletionSources],
      activateOnTyping: true,
      closeOnBlur: true,
      maxRenderedOptions: 15,
    }),
    
    // Focus/blur and keydown handlers
    EditorView.domEventHandlers({
      focus(event, view) {
        view.dispatch({
          effects: focusEffect.of(true)
        });
        return false;
      },
      
      blur(event, view) {
        view.dispatch({
          effects: focusEffect.of(false)
        });
        return false;
      },
      
      keydown(event, view) {
        // Optional: Ctrl+Space for explicit completion
        if (event.key === ' ' && event.ctrlKey) {
          setTimeout(() => {
            const result = startCompletion(view);
          }, 10);
        }
        return false;
      }
    })
  ];
}