import { ViewPlugin, Decoration, WidgetType, EditorView } from "@codemirror/view";
import { StateEffect, StateField, RangeSet } from "@codemirror/state";

/**
 * The 8-color palette shared with AwarenessAvatar.
 * Color is assigned deterministically by userId.charCodeAt(0) % 8.
 */
const PRESENCE_COLORS = [
  '#4f8ff7', '#e06c75', '#e5c07b', '#56b6c2',
  '#c678dd', '#98c379', '#d19a66', '#61afef',
];

export function getPresenceColor(userId) {
  if (!userId) return PRESENCE_COLORS[0];
  return PRESENCE_COLORS[userId.charCodeAt(0) % PRESENCE_COLORS.length];
}

/**
 * Cursor widget: a thin colored vertical bar with a floating label.
 * The label shows the user's initial(s) and appears on hover.
 */
class RemoteCursorWidget extends WidgetType {
  constructor(color, label) {
    super();
    this.color = color;
    this.label = label;
  }

  eq(other) {
    return other.color === this.color && other.label === this.label;
  }

  toDOM() {
    const wrap = document.createElement("span");
    wrap.style.cssText = `
      position: relative;
      display: inline-block;
      width: 0;
      height: 1em;
      overflow: visible;
      pointer-events: none;
    `;

    // The cursor bar
    const bar = document.createElement("span");
    bar.style.cssText = `
      position: absolute;
      top: 0;
      left: -1px;
      width: 2px;
      height: 1em;
      background: ${this.color};
      border-radius: 1px;
    `;

    // The floating label above the cursor bar
    const lbl = document.createElement("span");
    lbl.textContent = this.label;
    lbl.style.cssText = `
      position: absolute;
      bottom: 100%;
      left: -1px;
      padding: 1px 4px;
      font-size: 10px;
      line-height: 1.4;
      white-space: nowrap;
      background: ${this.color};
      color: #fff;
      border-radius: 3px 3px 3px 0;
      pointer-events: none;
      opacity: 0.9;
    `;

    wrap.appendChild(bar);
    wrap.appendChild(lbl);
    return wrap;
  }

  ignoreEvent() { return true; }
}

/**
 * StateEffect used by React to push new remote-cursor data into the extension
 * without recreating the editor.
 *
 * Payload: Array<{ userId, displayName, color, cursor: { line, ch } }>
 */
export const setRemoteCursors = StateEffect.define();

/**
 * StateField that holds the current Decoration.set for remote cursors.
 */
const remoteCursorField = StateField.define({
  create() { return Decoration.none; },
  update(deco, tr) {
    // Map decorations through document changes so positions stay correct
    deco = deco.map(tr.changes);

    for (const effect of tr.effects) {
      if (effect.is(setRemoteCursors)) {
        const cursors = effect.value;
        if (!cursors || cursors.length === 0) {
          deco = Decoration.none;
          continue;
        }

        const widgets = [];
        for (const { userId, displayName, color, cursor } of cursors) {
          if (!cursor) continue;
          const { line, ch } = cursor;
          // CodeMirror lines are 1-indexed; our line is 0-indexed
          const cmLine = line + 1;
          if (cmLine < 1 || cmLine > tr.state.doc.lines) continue;
          const lineObj = tr.state.doc.line(cmLine);
          const pos = Math.min(lineObj.from + ch, lineObj.to);
          const initial = (displayName || userId || '?').charAt(0).toUpperCase();
          widgets.push(
            Decoration.widget({
              widget: new RemoteCursorWidget(color, initial),
              side: 1,
            }).range(pos)
          );
        }

        // RangeSet requires sorted, non-overlapping ranges
        widgets.sort((a, b) => a.from - b.from);
        deco = widgets.length > 0
          ? Decoration.set(widgets, /* sort= */ false)
          : Decoration.none;
      }
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/**
 * The extension to mount in the CodeMirror editor.
 * Provides the StateField so remote cursors are rendered.
 * React pushes updates via `view.dispatch({ effects: setRemoteCursors.of(cursors) })`.
 */
export function remoteAwarenessExtension() {
  return [remoteCursorField];
}
