import { StateField, StateEffect } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";

// Effect for updating the current line
const setCursorLine = StateEffect.define();

// State field to track the current cursor line
const cursorLineField = StateField.define({
  create() {
    return 0;
  },
  update(value, tr) {
    for (let e of tr.effects) {
      if (e.is(setCursorLine)) {
        return e.value;
      }
    }
    // Update cursor line based on selection changes
    if (tr.selection) {
      return tr.state.doc.lineAt(tr.selection.main.head).number;
    }
    return value;
  }
});

// Decoration types for hiding different markdown elements
const hiddenDecoration = Decoration.mark({ 
  class: "cm-markdown-hidden",
  attributes: { "aria-hidden": "true" }
});

// Decoration for replacing checkboxes with Unicode characters
const checkboxDecoration = (isChecked) => Decoration.replace({
  widget: new (class extends WidgetType {
    toDOM() {
      const span = document.createElement('span');
      span.className = 'cm-checkbox-unicode';
      span.textContent = isChecked ? '☑' : '☐';
      span.style.color = 'inherit';
      span.style.marginRight = '4px';
      return span;
    }
  })()
});

// State field for managing hidden decorations
const markdownHidingField = StateField.define({
  create(state) {
    return buildDecorations(state);
  },
  update(decorations, tr) {
    if (tr.docChanged || tr.selection || tr.effects.some(e => e.is(setCursorLine))) {
      return buildDecorations(tr.state);
    }
    return decorations.map(tr.changes);
  },
  provide: f => EditorView.decorations.from(f)
});

// Build decorations for hiding markdown syntax
function buildDecorations(state) {
  const decorations = [];
  const currentLine = state.field(cursorLineField);
  const tree = syntaxTree(state);
  
  tree.iterate({
    enter(node) {
      const { from, to, type } = node;
      const lineNumber = state.doc.lineAt(from).number;
      
      // Skip if we're on the current line (where cursor is)
      if (lineNumber === currentLine) {
        return;
      }
      
      // Handle various markdown syntax elements
      if (shouldHideNode(type.name)) {
        decorations.push(hiddenDecoration.range(from, to));
      }
    }
  });
  
  return Decoration.set(decorations);
}

// Determine if a syntax node should be hidden
function shouldHideNode(nodeName) {
  const hiddenNodes = [
    'StrongEmphasis', // **text** or __text__
    'Emphasis',       // *text* or _text_
    'InlineCode',     // `code`
    'CodeMark',       // The ` marks around code
    'EmphasisMark',   // The * or _ marks
    'StrongEmphasisMark', // The ** or __ marks
  ];
  
  return hiddenNodes.includes(nodeName);
}

// Extension that handles cursor position updates
const cursorTracker = EditorView.updateListener.of((update) => {
  if (update.selectionSet) {
    const cursorLine = update.state.doc.lineAt(update.state.selection.main.head).number;
    const currentField = update.state.field(cursorLineField);
    
    if (cursorLine !== currentField) {
      update.view.dispatch({
        effects: setCursorLine.of(cursorLine)
      });
    }
  }
});

// More precise decoration for just the markers, not the content
function buildPreciseDecorations(state) {
  const decorations = [];
  const currentLine = state.field(cursorLineField);
  const doc = state.doc;
  
  // Process line by line to find markdown patterns
  for (let line = 1; line <= doc.lines; line++) {
    // Skip current line
    if (line === currentLine) {
      continue;
    }
    
    const lineObj = doc.line(line);
    const lineText = lineObj.text;
    
    // Handle checklist items specially
    const checklistMatch = lineText.match(/^(\s*[-*+]\s*)(\[[ x]\])/);
    if (checklistMatch) {
      const [, prefix, checkbox] = checklistMatch;
      const isChecked = checkbox === '[x]';
      
      // Replace the checkbox with Unicode character
      decorations.push(checkboxDecoration(isChecked).range(
        lineObj.from + prefix.length,
        lineObj.from + prefix.length + checkbox.length
      ));
      continue; // Skip other markdown processing for this line
    }
    
    // Find and hide markdown patterns manually since syntax tree might not be reliable
    let pos = 0;
    while (pos < lineText.length) {
      // Find bold markers **
      if (lineText.substr(pos, 2) === '**') {
        // Find the closing **
        const nextBold = lineText.indexOf('**', pos + 2);
        if (nextBold !== -1) {
          // Hide opening **
          decorations.push(hiddenDecoration.range(
            lineObj.from + pos, 
            lineObj.from + pos + 2
          ));
          // Hide closing **
          decorations.push(hiddenDecoration.range(
            lineObj.from + nextBold, 
            lineObj.from + nextBold + 2
          ));
          pos = nextBold + 2;
          continue;
        }
      }
      
      // Find italic markers * (but not **)
      else if (lineText.charAt(pos) === '*' && 
               lineText.charAt(pos + 1) !== '*' && 
               lineText.charAt(pos - 1) !== '*') {
        // Find the closing *
        const nextItalic = lineText.indexOf('*', pos + 1);
        if (nextItalic !== -1 && lineText.charAt(nextItalic + 1) !== '*') {
          // Hide opening *
          decorations.push(hiddenDecoration.range(
            lineObj.from + pos, 
            lineObj.from + pos + 1
          ));
          // Hide closing *
          decorations.push(hiddenDecoration.range(
            lineObj.from + nextItalic, 
            lineObj.from + nextItalic + 1
          ));
          pos = nextItalic + 1;
          continue;
        }
      }
      
      // Find italic markers _ (but not __)
      else if (lineText.charAt(pos) === '_' && 
               lineText.charAt(pos + 1) !== '_' && 
               lineText.charAt(pos - 1) !== '_') {
        // Find the closing _
        const nextUnderscore = lineText.indexOf('_', pos + 1);
        if (nextUnderscore !== -1 && lineText.charAt(nextUnderscore + 1) !== '_') {
          // Hide opening _
          decorations.push(hiddenDecoration.range(
            lineObj.from + pos, 
            lineObj.from + pos + 1
          ));
          // Hide closing _
          decorations.push(hiddenDecoration.range(
            lineObj.from + nextUnderscore, 
            lineObj.from + nextUnderscore + 1
          ));
          pos = nextUnderscore + 1;
          continue;
        }
      }
      
      // Find bold markers __ (double underscore)
      else if (lineText.substr(pos, 2) === '__') {
        // Find the closing __
        const nextDoubleBold = lineText.indexOf('__', pos + 2);
        if (nextDoubleBold !== -1) {
          // Hide opening __
          decorations.push(hiddenDecoration.range(
            lineObj.from + pos, 
            lineObj.from + pos + 2
          ));
          // Hide closing __
          decorations.push(hiddenDecoration.range(
            lineObj.from + nextDoubleBold, 
            lineObj.from + nextDoubleBold + 2
          ));
          pos = nextDoubleBold + 2;
          continue;
        }
      }
      
      // Find inline code markers ` (but not in checklist context)
      else if (lineText.charAt(pos) === '`') {
        // Make sure we're not in a checklist line
        if (!lineText.match(/^\s*[-*+]\s*\[[ x]\]/)) {
          const nextTick = lineText.indexOf('`', pos + 1);
          if (nextTick !== -1) {
            // Hide opening `
            decorations.push(hiddenDecoration.range(
              lineObj.from + pos, 
              lineObj.from + pos + 1
            ));
            // Hide closing `
            decorations.push(hiddenDecoration.range(
              lineObj.from + nextTick, 
              lineObj.from + nextTick + 1
            ));
            pos = nextTick + 1;
            continue;
          }
        }
      }
      
      pos++;
    }
  }
  
  return Decoration.set(decorations);
}

// Updated hiding field with precise decorations
const preciseMarkdownHidingField = StateField.define({
  create(state) {
    return buildPreciseDecorations(state);
  },
  update(decorations, tr) {
    if (tr.docChanged || tr.selection || tr.effects.some(e => e.is(setCursorLine))) {
      return buildPreciseDecorations(tr.state);
    }
    return decorations.map(tr.changes);
  },
  provide: f => EditorView.decorations.from(f)
});

// Theme for hidden elements
const markdownHidingTheme = EditorView.theme({
  '.cm-markdown-hidden': {
    display: 'none !important'
  }
});

// Main extension that combines all the hiding functionality
export function createMarkdownHidingExtensions() {
  return [
    cursorLineField,
    preciseMarkdownHidingField,
    cursorTracker,
    markdownHidingTheme
  ];
}

// Alternative version that keeps some visual indication
export function createMarkdownHidingWithIndicators() {
  const indicatorTheme = EditorView.theme({
    '.cm-markdown-hidden': {
      opacity: '0.3',
      fontSize: '0.8em',
      color: 'var(--text-muted, #999)'
    }
  });

  return [
    cursorLineField,
    preciseMarkdownHidingField,
    cursorTracker,
    indicatorTheme
  ];
}

// Configurable version with options
export function createMarkdownHidingWithOptions(options = {}) {
  const {
    hideOnCurrentLine = false,
    showIndicators = false,
    hideHeadings = false,
    hideLinks = false,
    adjacentLineBuffer = 0
  } = options;

  // Custom decoration builder with options
  function buildConfigurableDecorations(state) {
    const decorations = [];
    const currentLine = state.field(cursorLineField);
    const doc = state.doc;
    
    // Process line by line
    for (let line = 1; line <= doc.lines; line++) {
      // Check if we should skip based on current line and buffer
      if (!hideOnCurrentLine && Math.abs(line - currentLine) <= adjacentLineBuffer) {
        continue;
      }
      
      const lineObj = doc.line(line);
      const lineText = lineObj.text;
      
      // Handle checklist items specially (always show as icons)
      const checklistMatch = lineText.match(/^(\s*[-*+]\s*)(\[[ x]\])/);
      if (checklistMatch) {
        const [, prefix, checkbox] = checklistMatch;
        const isChecked = checkbox === '[x]';
        
        // Replace the checkbox with Unicode character
        decorations.push(checkboxDecoration(isChecked).range(
          lineObj.from + prefix.length,
          lineObj.from + prefix.length + checkbox.length
        ));
        continue; // Skip other markdown processing for this line
      }
      
      let pos = 0;
      while (pos < lineText.length) {
        // Bold markers **
        if (lineText.substr(pos, 2) === '**') {
          const nextBold = lineText.indexOf('**', pos + 2);
          if (nextBold !== -1) {
            decorations.push(hiddenDecoration.range(lineObj.from + pos, lineObj.from + pos + 2));
            decorations.push(hiddenDecoration.range(lineObj.from + nextBold, lineObj.from + nextBold + 2));
            pos = nextBold + 2;
            continue;
          }
        }
        
        // Italic markers * (single)
        else if (lineText.charAt(pos) === '*' && 
                 lineText.charAt(pos + 1) !== '*' && 
                 lineText.charAt(pos - 1) !== '*') {
          const nextItalic = lineText.indexOf('*', pos + 1);
          if (nextItalic !== -1 && lineText.charAt(nextItalic + 1) !== '*') {
            decorations.push(hiddenDecoration.range(lineObj.from + pos, lineObj.from + pos + 1));
            decorations.push(hiddenDecoration.range(lineObj.from + nextItalic, lineObj.from + nextItalic + 1));
            pos = nextItalic + 1;
            continue;
          }
        }
        
        // Inline code markers `
        else if (lineText.charAt(pos) === '`') {
          const nextTick = lineText.indexOf('`', pos + 1);
          if (nextTick !== -1) {
            decorations.push(hiddenDecoration.range(lineObj.from + pos, lineObj.from + pos + 1));
            decorations.push(hiddenDecoration.range(lineObj.from + nextTick, lineObj.from + nextTick + 1));
            pos = nextTick + 1;
            continue;
          }
        }
        
        // Heading markers # (if enabled)
        else if (hideHeadings && pos === 0 && lineText.charAt(pos) === '#') {
          const headerMatch = lineText.match(/^(#+)\s*/);
          if (headerMatch) {
            decorations.push(hiddenDecoration.range(lineObj.from, lineObj.from + headerMatch[0].length));
            pos += headerMatch[0].length;
            break; // Move to next line
          }
        }
        
        pos++;
      }
    }
    
    return Decoration.set(decorations);
  }

  const configurableField = StateField.define({
    create(state) {
      return buildConfigurableDecorations(state);
    },
    update(decorations, tr) {
      if (tr.docChanged || tr.selection || tr.effects.some(e => e.is(setCursorLine))) {
        return buildConfigurableDecorations(tr.state);
      }
      return decorations.map(tr.changes);
    },
    provide: f => EditorView.decorations.from(f)
  });

  const theme = showIndicators 
    ? EditorView.theme({
        '.cm-markdown-hidden': {
          opacity: '0.3',
          fontSize: '0.8em',
          color: 'var(--text-muted, #999)'
        }
      })
    : markdownHidingTheme;

  return [
    cursorLineField,
    configurableField,
    cursorTracker,
    theme
  ];
}