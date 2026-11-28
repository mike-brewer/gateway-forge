// src/renderer/.../TableSection.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, Icon } from "../../../common/dom";
import { ID } from "../../../utils/helpers";
import { useMenuStore } from "../../../stores/useMenuStore";

// ---------------- utilities ----------------
function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function normalizeColumns(cols) {
  const arr = Array.isArray(cols) ? cols : [];
  return arr.map((c, i) => ({
    id: c?.id || `col-${ID()}`,
    name: c?.name ?? "",
    width: typeof c?.width === "number" ? c.width : 140,
    _i: i,
    ...c,
  }));
}

function normalizeRows(rows) {
  const arr = Array.isArray(rows) ? rows : [];
  return arr.map((r) => ({
    id: r?.id || `row-${ID()}`,
    cells: r?.cells && typeof r.cells === "object" ? r.cells : {},
    ...r,
  }));
}

function ensureRowCount(nextRows, count) {
  const out = nextRows.slice();
  while (out.length < count) out.push({ id: `row-${ID()}`, cells: {} });
  return out;
}

function ensureColCount(nextCols, count) {
  const out = nextCols.slice();
  while (out.length < count) out.push({ id: `col-${ID()}`, name: "", width: 140 });
  return out;
}

// contentEditable helpers
function getText(el) {
  return (el?.textContent ?? "").replace(/\u00A0/g, "");
}

function selectAll(el) {
  if (!el) return;
  const r = document.createRange();
  r.selectNodeContents(el);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}

function getCaretEdge(el) {
  const sel = window.getSelection();
  if (!el || !sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!el.contains(range.startContainer)) return null;

  // If the selection is in a text node, compare offsets to node length
  if (range.startContainer.nodeType === 3) {
    const len = range.startContainer.nodeValue?.length ?? 0;
    return { atStart: range.startOffset === 0, atEnd: range.startOffset === len };
  }

  // Otherwise treat offsets relative to child nodes
  return {
    atStart: range.startOffset === 0,
    atEnd: range.startOffset === el.childNodes.length,
  };
}

// ---------------- hooks ----------------
function useTableModel(section, updateSection) {
  const sectionId = section?.id;

  const columns = useMemo(() => normalizeColumns(section?.columns), [section?.columns]);
  const rows = useMemo(() => normalizeRows(section?.rows), [section?.rows]);

  // Keep latest data in refs so callbacks can be stable (good for memo)
  const colsRef = useRef(columns);
  const rowsRef = useRef(rows);
  useEffect(() => {
    colsRef.current = columns;
  }, [columns]);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const commitColumns = useCallback(
    (nextCols) => {
      updateSection?.(sectionId, { columns: nextCols });
    },
    [updateSection, sectionId]
  );

  const commitRows = useCallback(
    (nextRows) => {
      updateSection?.(sectionId, { rows: nextRows });
    },
    [updateSection, sectionId]
  );

  const setHeader = useCallback(
    (colId, name) => {
      const current = colsRef.current || [];
      const next = current.map((c) => (c.id === colId ? { ...c, name } : c));
      commitColumns(next);
    },
    [commitColumns]
  );

  const setCell = useCallback(
    (rowId, colId, value) => {
      const current = rowsRef.current || [];
      const next = current.map((r) => {
        if (r.id !== rowId) return r;
        return { ...r, cells: { ...(r.cells || {}), [colId]: value } };
      });
      commitRows(next);
    },
    [commitRows]
  );

  const addRow = useCallback(() => {
    const current = rowsRef.current || [];
    const next = current.concat([{ id: `row-${ID()}`, cells: {} }]);
    commitRows(next);
    return next.length - 1;
  }, [commitRows]);

  const addColumn = useCallback(() => {
    const current = colsRef.current || [];
    const next = current.concat([{ id: `col-${ID()}`, name: "", width: 140 }]);
    commitColumns(next);
    return next.length - 1;
  }, [commitColumns]);

  const applyPasteGrid = useCallback(
    (startR, startC, grid) => {
      const currentCols = colsRef.current || [];
      const currentRows = rowsRef.current || [];

      const neededRows = startR + grid.length;
      const neededCols = startC + Math.max(...grid.map((r) => r.length), 1);

      let nextCols = currentCols.slice();
      let nextRows = currentRows.map((r) => ({ ...r, cells: { ...(r.cells || {}) } }));

      if (neededCols > nextCols.length) nextCols = ensureColCount(nextCols, neededCols);
      if (neededRows > nextRows.length) nextRows = ensureRowCount(nextRows, neededRows);

      for (let r = 0; r < grid.length; r++) {
        for (let c = 0; c < grid[r].length; c++) {
          const rr = startR + r;
          const cc = startC + c;
          const row = nextRows[rr];
          const col = nextCols[cc];
          if (!row || !col) continue;
          row.cells[col.id] = grid[r][c] ?? "";
        }
      }

      if (nextCols.length !== currentCols.length) commitColumns(nextCols);
      commitRows(nextRows);

      return { endR: startR + grid.length - 1, endC: startC + (grid[0]?.length || 1) - 1 };
    },
    [commitColumns, commitRows]
  );

  return {
    columns,
    rows,
    commitColumns,
    commitRows,
    setHeader,
    setCell,
    addRow,
    addColumn,
    applyPasteGrid,
  };
}

function useColumnWidths(columns, commitColumns) {
  const [widthByCol, setWidthByCol] = useState(() => {
    const m = {};
    for (const c of columns) m[c.id] = c.width;
    return m;
  });

  useEffect(() => {
    const m = {};
    for (const c of columns) m[c.id] = c.width;
    setWidthByCol(m);
  }, [columns]);

  const resizeRef = useRef({ colId: null, startX: 0, startW: 0, liveW: 0 });

  const onResizeStart = useCallback(
    (e, colId) => {
        e.preventDefault();
        e.stopPropagation();

        const startW = widthByCol[colId] ?? columns.find((c) => c.id === colId)?.width ?? 140;
        resizeRef.current = { colId, startX: e.clientX, startW, liveW: startW };

        const prevUserSelect = document.body.style.userSelect;
        document.body.style.userSelect = "none";

        // capture pointer so we keep getting events even if cursor leaves the handle
        try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {}

        const onMove = (ev) => {
        const st = resizeRef.current;
        if (!st?.colId) return;
        const dx = ev.clientX - st.startX;
        const nextW = Math.max(60, Math.round(st.startW + dx));
        st.liveW = nextW;
        setWidthByCol((m) => ({ ...m, [st.colId]: nextW }));
        };

        const onUp = () => {
        const st = resizeRef.current;
        resizeRef.current = { colId: null, startX: 0, startW: 0, liveW: 0 };

        document.body.style.userSelect = prevUserSelect;

        if (st?.colId) {
            const nextCols = columns.map((c) =>
            c.id === st.colId ? { ...c, width: st.liveW } : c
            );
            commitColumns(nextCols);
        }

        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
    },
    [widthByCol, columns, commitColumns]
    );


  return { widthByCol, onResizeStart };
}

// ---------------- memoized components ----------------
const HeaderCell = React.memo(function HeaderCell({
  col,
  colIndex,
  width,
  colors,
  headerRefs,
  onCommitHeader,
  onResizeStart,
  onFocusFirstRow,
  editableStyle,
  border,
  headBg,
  onColumnOptions
}) {
  return (
    <th
        onContextMenu={(e) => onColumnOptions(e, col.id)}
        style={{
            border,
            background: headBg,
            position: "relative",
            padding: 0,
            verticalAlign: "top",
        }}
    >
      <div
        ref={(el) => {
          if (el) headerRefs.current.set(col.id, el);
          else headerRefs.current.delete(col.id);
        }}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        style={editableStyle}
        onFocus={(e) => requestAnimationFrame(() => selectAll(e.currentTarget))}
        onBlur={(e) => onCommitHeader(col.id, getText(e.currentTarget))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            onFocusFirstRow(colIndex);
          }
        }}
      >
        {col.name}
      </div>

      <div
        onPointerDown={(e) => onResizeStart(e, col.id)}
        style={{
            position: "absolute",
            right: 0,
            top: 0,
            width: 12,
            height: "100%",
            cursor: "col-resize",
            userSelect: "none",
            zIndex: 9999,
            touchAction: "none",
        }}

        title="Drag to resize"
      />
    </th>
  );
});










const TableHeader = React.memo(function TableHeader({
  columns,
  widthByCol,
  colors,
  headerRefs,
  onCommitHeader,
  onResizeStart,
  onFocusFirstRow,
  styles,
  onColumnOptions
}) {
  return (
    <thead>
      <tr>
        <td style={{background: styles.headBg, border: styles.border}}></td>
        {columns.map((col, cIndex) => {
          const w = widthByCol[col.id] ?? col.width ?? 140;
          return (
            <HeaderCell
              key={col.id}
              col={col}
              colIndex={cIndex}
              width={w}
              colors={colors}
              headerRefs={headerRefs}
              onCommitHeader={onCommitHeader}
              onResizeStart={onResizeStart}
              onFocusFirstRow={onFocusFirstRow}
              editableStyle={styles.editable}
              border={styles.border}
              headBg={styles.headBg}
              onColumnOptions={onColumnOptions}
            />
          );
        })}
      </tr>
    </thead>
  );
});










const BodyCell = React.memo(function BodyCell({
  rowId,
  colId,
  text,
  width,
  cellRef,
  onCommit,
  onKeyDown,
  onPaste,
  styles,
}) {
  return (
    <td style={{ width, border: styles.border, padding: 0, verticalAlign: "top" }}>
        <div
            ref={cellRef}
            contentEditable
            suppressContentEditableWarning
            spellCheck={false}
            style={styles.editable}
            onFocus={(e) => requestAnimationFrame(() => selectAll(e.currentTarget))}
            onBlur={(e) => onCommit(rowId, colId, getText(e.currentTarget))}
            onKeyDown={onKeyDown}
            onPaste={onPaste}>
            {text}
        </div>
    </td>
  );
}, (prev, next) => {
  // Keep comparison cheap: rerender only if the actual value/width changes
  return prev.text === next.text && prev.width === next.width;
});











const TableRow = React.memo(function TableRow({
  row,
  rIndex,
  columns,
  widthByCol,
  cellRefs,
  keyFor,
  onCommitCell,
  onCellKeyDown,
  onCellPaste,
  styles,
  colors,
  onRowOptions
}) {
  return (
    <tr>
        <td key='options-column' style={{background: styles.headBg, border: styles.border, position: 'sticky', left: 0, width: 20, maxWidth: 20}}>
            <Icon value='options' size='1.2em' hvBg={colors?.bg3} onClick={(e) => onRowOptions(e, row.id)} />
        </td>
        {columns.map((col, cIndex) => {
            const w = widthByCol[col.id] ?? col.width ?? 140;
            const v = row?.cells?.[col.id] ?? "";

            return (
            <BodyCell
                key={col.id}
                rowId={row.id}
                colId={col.id}
                text={v}
                width={w}
                cellRef={(el) => {
                const k = keyFor(row.id, col.id);
                if (el) cellRefs.current.set(k, el);
                else cellRefs.current.delete(k);
                }}
                onCommit={onCommitCell}
                onKeyDown={(e) => onCellKeyDown(e, rIndex, cIndex)}
                onPaste={(e) => onCellPaste(e, rIndex, cIndex)}
                styles={styles}
            />
            );
        })}
    </tr>
  );
}, (prev, next) => {
  // Only rerender row if:
  // - columns count changes (structure change)
  // - row cell values changed (row identity likely changes in store, but this is a cheap fallback)
  // - widths changed (only relevant if some column width changed)
  if (prev.columns.length !== next.columns.length) return false;
  if (prev.row !== next.row) return false; // if store creates new row objects on changes, this is sufficient
  return prev.widthByCol === next.widthByCol; // if widths map changes, allow rerender
});










const TableBody = React.memo(function TableBody({
  rows,
  columns,
  widthByCol,
  cellRefs,
  keyFor,
  onCommitCell,
  onCellKeyDown,
  onCellPaste,
  styles,
  colors,
  onRowOptions
}) {
  return (
    <tbody>
      {rows.map((row, rIndex) => (
        <TableRow
          key={row.id}
          row={row}
          rIndex={rIndex}
          columns={columns}
          widthByCol={widthByCol}
          cellRefs={cellRefs}
          keyFor={keyFor}
          onCommitCell={onCommitCell}
          onCellKeyDown={onCellKeyDown}
          onCellPaste={onCellPaste}
          styles={styles}
          colors={colors}
          onRowOptions={onRowOptions}
        />
      ))}
    </tbody>
  );
});











// ---------------- main component ----------------
export const TableSection = ({ section, updateSection, deleteSection, colors, editorRef }) => {
  const {
    columns,
    rows,
    setHeader,
    setCell,
    addRow,
    commitColumns,
    applyPasteGrid,
  } = useTableModel(section, updateSection);

  const { widthByCol, onResizeStart } = useColumnWidths(columns, commitColumns);

  const cellRefs = useRef(new Map());   // `${rowId}:${colId}` -> div
  const headerRefs = useRef(new Map()); // colId -> div
  const keyFor = useCallback((rowId, colId) => `${rowId}:${colId}`, []);

  const getCellEl = useCallback(
    (rowId, colId) => cellRefs.current.get(keyFor(rowId, colId)),
    [keyFor]
  );

  const focusCellByIndex = useCallback(
    (rIndex, cIndex) => {
      if (!rows.length || !columns.length) return;
      const ri = clamp(rIndex, 0, rows.length - 1);
      const ci = clamp(cIndex, 0, columns.length - 1);
      const rowId = rows[ri]?.id;
      const colId = columns[ci]?.id;
      if (!rowId || !colId) return;

      requestAnimationFrame(() => {
        const el = getCellEl(rowId, colId);
        if (el) {
          el.focus();
          selectAll(el);
        }
      });
    },
    [rows, columns, getCellEl]
  );

  const onFocusFirstRow = useCallback(
    (colIndex) => focusCellByIndex(0, colIndex),
    [focusCellByIndex]
  );

  // navigation (contentEditable)
  const onCellKeyDown = useCallback(
    (e, rIndex, cIndex) => {
      const colCount = columns.length;
      const rowCount = rows.length;
      if (!colCount || !rowCount) return;

      const go = (nr, nc) => {
        e.preventDefault();
        e.stopPropagation();
        focusCellByIndex(nr, nc);
      };

      if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();

        const dir = e.shiftKey ? -1 : 1;
        let nr = rIndex;
        let nc = cIndex + dir;

        if (nc < 0) {
          nr = rIndex - 1;
          nc = colCount - 1;
        } else if (nc >= colCount) {
          nr = rIndex + 1;
          nc = 0;
        }

        // tab out of last cell -> add row
        if (!e.shiftKey && rIndex === rowCount - 1 && cIndex === colCount - 1) {
          const newRowIndex = addRow();
          requestAnimationFrame(() => focusCellByIndex(newRowIndex, 0));
          return;
        }

        go(clamp(nr, 0, rowCount - 1), clamp(nc, 0, colCount - 1));
        return;
      }

      // Enter moves down (keeps cells single-paragraph; wrapping handled by CSS)
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();

        if (rIndex === rowCount - 1) {
          const newRowIndex = addRow();
          requestAnimationFrame(() => focusCellByIndex(newRowIndex, cIndex));
        } else {
          go(rIndex + 1, cIndex);
        }
        return;
      }

      // Arrow navigation (up/down always; left/right at edges)
      const caret = getCaretEdge(e.currentTarget);
      if (e.key === "ArrowUp") return go(rIndex - 1, cIndex);
      if (e.key === "ArrowDown") return go(rIndex + 1, cIndex);
      if (e.key === "ArrowLeft" && caret?.atStart) return go(rIndex, cIndex - 1);
      if (e.key === "ArrowRight" && caret?.atEnd) return go(rIndex, cIndex + 1);
    },
    [columns.length, rows.length, focusCellByIndex, addRow, columns, rows]
  );

  const onCellPaste = useCallback(
    (e, startR, startC) => {
      const text = e.clipboardData?.getData("text/plain");
      if (!text) return;

      // Single value paste: allow browser to paste normally into contentEditable
      if (!text.includes("\t") && !text.includes("\n") && !text.includes("\r")) return;

      e.preventDefault();
      e.stopPropagation();

      const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
      if (lines.length && lines[lines.length - 1] === "") lines.pop();

      const grid = lines.map((ln) => ln.split("\t"));
      const { endR, endC } = applyPasteGrid(startR, startC, grid);

      requestAnimationFrame(() => focusCellByIndex(endR, endC));
    },
    [applyPasteGrid, focusCellByIndex]
  );

  // styles
  const styles = useMemo(() => {
    const border = `1px solid ${colors?.bg3}`;
    return {
      border,
      headBg: colors?.bg2,
      tableBg: colors?.bg,
        
      editable: {
        outline: "none",
        padding: "2px 4px",
        width: "100%",
        boxSizing: "border-box",


        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        wordBreak: "break-word",
      },
    };
  }, [colors]);



  const onRowOptions = useCallback((e, rowId) => {
    const openMenu = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;


    const onDeleteRow = () => {
        const nextRows = rows.filter((r) => r.id !== rowId);
        updateSection?.(section.id, { rows: nextRows });
        closeMenu('custom-menu');
    };

    const onDeleteAllBelow = () => {
        const index = rows.findIndex((r) => r.id === rowId);
        if (index === -1) return;
        const nextRows = rows.slice(0, index+1);
        updateSection?.(section.id, { rows: nextRows });
        closeMenu('custom-menu');
    };


    const onInsertRowAbove = () => {
        const index = rows.findIndex((r) => r.id === rowId);
        if (index === -1) return;
        const newRow = { id: `row-${ID()}`, cells: {} };
        const nextRows = [...rows.slice(0, index), newRow, ...rows.slice(index)];
        updateSection?.(section.id, { rows: nextRows });
        closeMenu('custom-menu');
    };

    const onInsertRowBelow = () => {
        const index = rows.findIndex((r) => r.id === rowId);
        if (index === -1) return;
        const newRow = { id: `row-${ID()}`, cells: {} };
        const nextRows = [...rows.slice(0, index+1), newRow, ...rows.slice(index+1)];
        updateSection?.(section.id, { rows: nextRows });
        closeMenu('custom-menu');
    }




    openMenu('custom-menu', {
        type: 'custom-menu',
        position: {
            x: e.clientX,
            y: e.clientY
        },
        sections: [
            { bottomBorder: true, options: [
                { label: 'Insert Row Above', icon: 'add_row_above', colors, action: onInsertRowAbove },
                { label: 'Insert Row Below', icon: 'add_row_below', colors, action: onInsertRowBelow },
            ]},
            { options: [
                { label: 'Delete Row', icon: 'delete', color: colors?.red, action: onDeleteRow, colors },
                { label: 'Delete All Below', icon: 'delete', color: colors?.red, action: onDeleteAllBelow, colors }
            ]}
        ]
    });
  }, [colors, rows]);



    const onColumnOptions = useCallback((e, colId) => {
        e.preventDefault();
        e.stopPropagation();

        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const onDeleteColumn = () => {
            const nextCols = columns.filter((c) => c.id !== colId);
            const nextRows = rows.map((r) => {
                const cells = { ...(r.cells || {}) };
                delete cells[colId];
                return { ...r, cells };
            });
            updateSection?.(section.id, { columns: nextCols, rows: nextRows });
            closeMenu('custom-menu');
        };

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Insert Column Left', icon: 'add_column_left', colors },
                    { label: 'Insert Column Right', icon: 'add_column_right', colors },
                ]},
                { options: [
                    { label: 'Delete Column', icon: 'delete', color: colors?.red, action: onDeleteColumn, colors }
                ]}
            ]
        });
    }, [colors, columns, rows, updateSection, section.id]);

  return (
    <Column style={{ flexGrow: 1, overflow: "auto", scrollbarWidth: "thin" }}>
      <table
        style={{
            border: styles.border,
            borderCollapse: "collapse",
            background: styles.tableBg,
            tableLayout: "fixed",
            position: 'relative',

            // key bits:
            width: "max-content",   // table grows to sum of column widths
            minWidth: "100%",       // but never smaller than container
        }}>


        <colgroup>
            <col key='options-column' style={{width: 20, maxWidth: 20}} />
            {columns.map((col) => {
                const w = widthByCol[col.id] ?? col.width ?? 140;
                return <col key={col.id} style={{ width: `${w}px` }} />;
            })}
        </colgroup>

        <TableHeader
          columns={columns}
          widthByCol={widthByCol}
          colors={colors}
          headerRefs={headerRefs}
          onCommitHeader={setHeader}
          onResizeStart={onResizeStart}
          onFocusFirstRow={onFocusFirstRow}
          styles={styles}
          onColumnOptions={onColumnOptions}
        />

        <TableBody
          rows={rows}
          columns={columns}
          widthByCol={widthByCol}
          cellRefs={cellRefs}
          keyFor={keyFor}
          onCommitCell={setCell}
          onCellKeyDown={onCellKeyDown}
          onCellPaste={onCellPaste}
          styles={styles}
          colors={colors}
          onRowOptions={onRowOptions}
        />
      </table>
    </Column>
  );
};
