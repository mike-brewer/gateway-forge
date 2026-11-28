import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { mixHexColors } from "../../../utils/colors";
import { useTypesStore } from "../../../stores/useTypesStore";

/**
 * Resolve the accent colour for document mentions.
 * Checks the types store for a custom colour on the 'document' entity type,
 * falling back to `colors.orange`.
 */
function getDocMentionColor(colors) {
    const types = useTypesStore.getState().types;
    const typeColor = types?.entity?.document?.color;
    if (typeColor) {
        if (typeColor.startsWith('#')) return typeColor;
        if (colors?.[typeColor]) return colors[typeColor];
    }
    return colors?.orange || '#e67e22';
}






/**
 * Create a custom CodeMirror theme that matches the app's design system
 */
export function createMarkdownTheme(colors = {}, fontSize = 14) {
  // Debug colors object
  
  // Extract colors with sensible defaults
  const backgroundColor = colors.bg || '#ffffff';
  const foregroundColor = colors.text_dark || '#000000';
  const selectionColor = colors.blue || '#3390ff40';
  const cursorColor = colors.text_dark || '#888888';
  
  const mentionBg = colors.bg3 || '#e3f2fd';
  const mentionBorder = colors.bg3 || '#90caf9';
  const mentionText = colors.text || '#1565c0';
  const docMentionColor = getDocMentionColor(colors);

  // Base editor theme
  const baseTheme = EditorView.theme({
    "&": {
      color: foregroundColor,
      backgroundColor: backgroundColor,
      fontSize: `${fontSize}px`,
      fontFamily: "inherit",
    },
    
    ".cm-content": {
      padding: "16px",
      minHeight: "100%",
      lineHeight: "1.6",
      caretColor: cursorColor,
      outline: 'none !important',
      border: 'none !important',
      fontSize: `${fontSize}px`
    },
    
    ".cm-focused": {
      outline: "none !important",
      border: "none !important",
      boxShadow: "none !important",
    },

    ".ͼ1.cm-focused": {
      outline: 'none !important',
    },
    
    ".cm-editor": {
      height: "100%",
      outline: "none !important",
      border: "none !important",
    },
    
    ".cm-focused .cm-content": {
      outline: "none !important",
      border: "none !important",
    },
    
    ".cm-editor.cm-focused": {
      outline: "none !important",
      border: "none !important",
      boxShadow: "none !important",
    },

    // Target dynamically generated CodeMirror classes with .cm-focused
    "&.cm-focused": {
      outline: "none !important",
      border: "none !important", 
      boxShadow: "none !important",
    },

    // Additional catch-all for any focused CodeMirror elements
    "[class*='cm-focused']": {
      outline: "none !important",
      border: "none !important",
      boxShadow: "none !important",
    },

    // Placeholder text styling
    ".cm-placeholder": {
      color: colors.text || '#999999',
      opacity: 0.6,
      fontStyle: "italic",
    },
    
    ".cm-scroller": {
      fontFamily: "inherit",
    },
    
    ".cm-cursor": {
      borderLeftColor: cursorColor,
    },
    "&.cm-focused .cm-cursor": {
      borderLeftColor: cursorColor,
    },
    
    ".cm-selectionBackground": {
      backgroundColor: selectionColor,
    },
    
    "&.cm-focused .cm-selectionBackground": {
      backgroundColor: selectionColor,
    },

    // Mention styling - visual blocks when not editing
    ".cm-mention-widget": {
      display: "inline-block",
      backgroundColor: mentionBg,
      border: `1px solid ${mentionBorder}`,
      borderRadius: "3px",
      padding: "0px 6px",
      color: mentionText,
      fontSize: "0.9em",
      cursor: "pointer",
      userSelect: "none",
      verticalAlign: "baseline",
    },
    
    ".cm-mention-widget:hover": {
      backgroundColor: colors.bg1,
    },

    // Document mention styling - visual blocks with dashed underline accent
    ".cm-doc-mention-widget": {
      display: "inline-block",
      backgroundColor: mixHexColors(docMentionColor, colors?.bg, 85),
      borderBottom: `1.5px dashed ${docMentionColor}`,
      borderRadius: "3px",
      padding: "0px 6px",
      color: docMentionColor,
      fontSize: "0.9em",
      cursor: "pointer",
      userSelect: "none",
      verticalAlign: "baseline",
    },

    ".cm-doc-mention-widget:hover": {
      backgroundColor: mixHexColors(docMentionColor, colors?.bg, 75),
    },

    // Document mention editing mode - show raw [[id|text]]
    ".cm-doc-mention-raw": {
      color: docMentionColor,
      backgroundColor: mixHexColors(docMentionColor, colors?.bg, 90),
      padding: "0px 5px",
      borderRadius: "3px",
    },

    // Hashtag styling - visual blocks similar to mentions but with violet theme
    ".cm-hashtag-widget": {
      display: "inline-block",
      backgroundColor: mixHexColors(colors?.violet, colors?.bg, 85),
      borderRadius: "3px",
      padding: "0px 6px",
      color: colors.violet || '#7c3aed',
      fontSize: "0.9em",
      cursor: "pointer",
      userSelect: "none",
      verticalAlign: "baseline",
    },
    
    ".cm-hashtag-widget:hover": {
      backgroundColor: mixHexColors(colors?.violet, colors?.bg, 75),
    },

    // Mention editing mode - show raw markdown
    ".cm-mention-raw": {
      color: colors.text,
      backgroundColor: colors.bg3,
      padding: "0px 5px",
      borderRadius: "3px",
    },

    // Hashtag editing mode - show raw hashtag
    ".cm-hashtag-raw": {
      color: colors.violet || '#7c3aed',
      backgroundColor: mixHexColors(colors?.violet, colors?.bg, 85),
      padding: "0px 5px",
      borderRadius: "3px",
    },

    // Header widgets - styled as actual headers with typography hierarchy
    ".cm-header-widget": {
      display: "inline-block",
      fontWeight: "bold",
      color: colors.text_dark || colors.text,
      margin: "0px",
      padding: '0px',
      lineHeight: "1.1",
      cursor: "text",
      userSelect: "text",
      pointerEvents: "none",
    },
    
    ".cm-header-widget.cm-h1": {
      fontSize: `${fontSize * 1.8}px`,
      margin: 0,
      padding: 0
    },
    
    ".cm-header-widget.cm-h2": {
      fontSize: `${fontSize * 1.5}px`,
    },
    
    ".cm-header-widget.cm-h3": {
      fontSize: `${fontSize * 1.3}px`,
    },
    
    ".cm-header-widget.cm-h4": {
      fontSize: `${fontSize * 1.1}px`,
    },
    
    ".cm-header-widget.cm-h5": {
      fontSize: `${fontSize * 1.0}px`,
    },
    
    ".cm-header-widget.cm-h6": {
      fontSize: `${fontSize * 0.9}px`,
      opacity: 0.8,
    },

    // Header editing mode - show raw markdown with ### visible
    ".cm-header-raw": {
      lineHeight: "1.1",
    },

    // Line with focus gets special treatment
    ".cm-line.cm-mention-edit-mode .cm-mention-widget": {
      display: "none", // Hide widget, show raw text
    },
    
    ".cm-line.cm-mention-edit-mode .cm-mention-raw": {
      display: "inline", // Show raw text
    },

    // Autocomplete dropdown styling - compact design
    ".cm-tooltip-autocomplete": {
      backgroundColor: colors.bg || '#ffffff',
      border: `1px solid ${colors.bg3 || '#ccc'}`,
      borderRadius: "4px",
      boxShadow: "0 2px 8px rgba(0, 0, 0, 0.15)",
      zIndex: "9999",
      maxHeight: "160px",
      overflowY: "auto",
      minWidth: "180px",
      fontSize: `${Math.max(12, fontSize - 2)}px`, // Slightly smaller than content
    },

    ".cm-tooltip-autocomplete > ul": {
      listStyle: "none",
      margin: "0",
      padding: "2px",
    },

    ".cm-tooltip-autocomplete > ul > li": {
      padding: "4px 8px",
      height: "20px",
      maxHeight: "20px",
      lineHeight: "12px",
      borderBottom: "none",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      backgroundColor: colors.bg || '#ffffff',
      color: colors.text_dark || '#000000',
      overflow: "hidden",
      fontSize: `${Math.max(12, fontSize - 2)}px`,
    },

    ".cm-tooltip-autocomplete > ul > li:last-child": {
      borderBottom: "none",
    },

    ".cm-tooltip-autocomplete > ul > li:hover": {
      backgroundColor: colors.bg3 || '#e6f3ff',
      color: colors.text_dark || '#000000',
    },

    ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
      backgroundColor: colors.bg3 || '#e6f3ff',
      color: colors.text_dark || '#000000',
    },

    ".cm-completionLabel": {
      fontWeight: "400",
      fontSize: `${Math.max(12, fontSize - 2)}px`,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
    },

    ".cm-completionDetail": {
      display: "none", // Hide detail to keep items compact
    },

    // Hide close buttons and other unwanted tooltip elements
    ".cm-tooltip-close": {
      display: "none !important",
    },

    ".cm-tooltip .close": {
      display: "none !important", 
    },

    ".cm-completionInfo-close": {
      display: "none !important",
    },

    // Hide any button elements in the tooltip
    ".cm-tooltip-autocomplete button": {
      display: "none !important",
    },

    // Hide any elements with × or x content
    ".cm-tooltip-autocomplete *:before": {
      content: "none !important",
    },

    ".cm-tooltip-autocomplete *:after": {
      content: "none !important",
    },
  });

  // Syntax highlighting for markdown
  const highlightStyle = HighlightStyle.define([
    { tag: t.heading1, fontSize: "1.6em", fontWeight: "bold", color: colors.text_dark || '#2c3e50' },
    { tag: t.heading2, fontSize: "1.4em", fontWeight: "bold", color: colors.text_dark || '#2c3e50' },
    { tag: t.heading3, fontSize: "1.2em", fontWeight: "bold", color: colors.text_dark || '#2c3e50' },
    { tag: t.heading4, fontSize: "1.1em", fontWeight: "bold", color: colors.text_dark || '#2c3e50' },
    { tag: t.heading5, fontSize: "1.05em", fontWeight: "bold", color: colors.text_dark || '#2c3e50' },
    { tag: t.heading6, fontSize: "1em", fontWeight: "bold", color: colors.text_dark || '#2c3e50' },
    
    { tag: t.strong, fontWeight: "bold" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.strikethrough, textDecoration: "line-through" },
    
    { tag: t.monospace, 
      backgroundColor: colors.bg1 || '#f8f9fa',
      color: colors.text || '#e83e8c',
      padding: "2px 4px",
      borderRadius: "3px",
      fontSize: "0.9em",
      fontFamily: "Monaco, Consolas, 'Courier New', monospace"
    },
    
    { tag: t.link, 
      color: colors.text,
      textDecoration: "underline"
    },
    
    { tag: t.quote,
      color: colors.text || '#6c757d',
      fontStyle: "italic"
    },
    
    { tag: t.list,
      color: foregroundColor
    },
    
    { tag: t.meta, // Markdown syntax characters like #, *, etc.
      color: colors.text,
      opacity: 0.7
    },
  ]);

  return [baseTheme, syntaxHighlighting(highlightStyle)];
}