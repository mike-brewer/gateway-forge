import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom";
import { DateInput, Input, TimeInput } from "../../../common/input";
import { ParagraphSection } from "../../editor/sections/ParagraphSection";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useStateStore } from "../../../stores/useStateStore";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useGetEntityColor } from "../../../utils/hooks/useColorManagement";
import { useMentionResolver, useMentionsOnSectionsChange } from "../../editor/utils/mention";
import { toUniversalAbs } from "../../calendar/utils/structure";
import { ID } from "../../../utils/helpers";
import { DEFAULT_COLUMNS, AVAILABLE_COLUMNS } from "./columns";
import { useCalendarDocuments, isDocumentItem } from "../../calendar/utils/useCalendarDocuments";
import { useDocumentsStore } from "../../../stores/useDocumentsStore";

// ── constants ─────────────────────────────────────────────────────────────────
const EMPTY_ARRAY = Object.freeze([]);
const MIN_COL_W = 60;

// ── sort comparators ──────────────────────────────────────────────────────────
function compare(a, b, colId, dir, byId) {
    let va, vb;
    switch (colId) {
        case 'name':
            va = (a.name || '').toLowerCase();
            vb = (b.name || '').toLowerCase();
            return dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
        case 'startDate':
            va = a.data?.start?.abs ?? -Infinity;
            vb = b.data?.start?.abs ?? -Infinity;
            return dir === 'asc' ? va - vb : vb - va;
        case 'endDate':
            va = a.data?.end?.abs ?? -Infinity;
            vb = b.data?.end?.abs ?? -Infinity;
            return dir === 'asc' ? va - vb : vb - va;
        case 'calendars': {
            const namesA = (a.data?.calendarIds || []).map(id => byId?.[id]?.name || '').join(', ').toLowerCase();
            const namesB = (b.data?.calendarIds || []).map(id => byId?.[id]?.name || '').join(', ').toLowerCase();
            return dir === 'asc' ? namesA.localeCompare(namesB) : namesB.localeCompare(namesA);
        }
        case 'groups': {
            const ga = (a.data?.eventGroups || []).join(', ').toLowerCase();
            const gb = (b.data?.eventGroups || []).join(', ').toLowerCase();
            return dir === 'asc' ? ga.localeCompare(gb) : gb.localeCompare(ga);
        }
        case 'description': {
            const da = stripHtml(a.data?.description || '').toLowerCase();
            const db = stripHtml(b.data?.description || '').toLowerCase();
            return dir === 'asc' ? da.localeCompare(db) : db.localeCompare(da);
        }
        default:
            return 0;
    }
}

function stripHtml(html) {
    if (!html) return '';
    try {
        return new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
    } catch {
        return html.replace(/<[^>]*>/g, '');
    }
}

// ── column resize hook (mirrors TableSection pattern) ─────────────────────────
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

    const onResizeStart = useCallback((e, colId) => {
        e.preventDefault();
        e.stopPropagation();

        const startW = widthByCol[colId] ?? columns.find(c => c.id === colId)?.width ?? 140;
        resizeRef.current = { colId, startX: e.clientX, startW, liveW: startW };

        const prevUserSelect = document.body.style.userSelect;
        document.body.style.userSelect = 'none';

        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch {}

        const onMove = (ev) => {
            const st = resizeRef.current;
            if (!st?.colId) return;
            const dx = ev.clientX - st.startX;
            const nextW = Math.max(MIN_COL_W, Math.round(st.startW + dx));
            st.liveW = nextW;
            setWidthByCol(m => ({ ...m, [st.colId]: nextW }));
        };

        const onUp = () => {
            const st = resizeRef.current;
            resizeRef.current = { colId: null, startX: 0, startW: 0, liveW: 0 };
            document.body.style.userSelect = prevUserSelect;
            if (st?.colId) {
                const nextCols = columns.map(c =>
                    c.id === st.colId ? { ...c, width: st.liveW } : c
                );
                commitColumns(nextCols);
            }
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    }, [widthByCol, columns, commitColumns]);

    return { widthByCol, onResizeStart };
}

// ══════════════════════════════════════════════════════════════════════════════
// ── MAIN COMPONENT ──────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
export const TimelineChronology = ({ calendar, layoutIndex, colors, showDocuments, timelineActiveGroups, timelineSelectedId, timelineSelectedType }) => {
    const updateLayout = useStateStore((s) => s.updateLayout);
    const byId         = useEntitiesStore((s) => s.byId);
    const allIds       = useEntitiesStore((s) => s.allIds);
    const updateEntity = useEntitiesStore((s) => s.update);

    const sortCol = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.chronologySortCol ?? 'startDate');
    const sortDir = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.chronologySortDir ?? 'asc');

    // ── columns from calendar entity ─────────────────────────────────────────
    const columns = useMemo(() =>
        calendar?.data?.chronologyColumns ?? DEFAULT_COLUMNS,
        [calendar?.data?.chronologyColumns]
    );

    const commitColumns = useCallback((nextCols) => {
        useEntitiesStore.getState().update(calendar.id, {
            data: { ...(calendar.data || {}), chronologyColumns: nextCols }
        });
    }, [calendar?.id, calendar?.data]);

    const { widthByCol, onResizeStart } = useColumnWidths(columns, commitColumns);
    // ── documents with dates ──────────────────────────────────────────────────────
    const calendarDocuments = useCalendarDocuments(showDocuments);
    // ── event filtering (same as TimelineView) ───────────────────────────────
    const allCalendarEntities = useMemo(() => {
        const result = [];
        for (const id of (allIds || EMPTY_ARRAY)) {
            const entity = byId?.[id];
            if (entity?.data?.calendarIds?.length > 0) result.push(entity);
        }
        return result.length > 0 ? result : EMPTY_ARRAY;
    }, [allIds, byId]);

    const events = useMemo(() => {
        if (!calendar?.id) return EMPTY_ARRAY;
        let filtered = allCalendarEntities.filter(
            ev => !ev.deleted_at && ev.data?.calendarIds?.includes(calendar.id)
        );
        if (timelineActiveGroups?.length > 0) {
            filtered = filtered.filter(ev =>
                ev.data?.eventGroups?.some(g => timelineActiveGroups.includes(g))
            );
        }
        // Merge document items (filtered by active groups when applicable)
        if (calendarDocuments.length > 0) {
            let docs = calendarDocuments;
            if (timelineActiveGroups?.length > 0) {
                docs = docs.filter(doc =>
                    doc.data?.eventGroups?.some(g => timelineActiveGroups.includes(g))
                );
            }
            if (docs.length > 0) filtered = [...filtered, ...docs];
        }
        filtered.sort((a, b) => compare(a, b, sortCol, sortDir, byId));
        return filtered;
    }, [allCalendarEntities, calendarDocuments, calendar?.id, timelineActiveGroups, sortCol, sortDir, byId]);

    const getEntityColor = useGetEntityColor(colors);

    // ── sort handler ─────────────────────────────────────────────────────────
    const onSort = useCallback((colId) => {
        if (colId === sortCol) {
            updateLayout(layoutIndex, { chronologySortDir: sortDir === 'asc' ? 'desc' : 'asc' });
        } else {
            updateLayout(layoutIndex, { chronologySortCol: colId, chronologySortDir: 'asc' });
        }
    }, [sortCol, sortDir, layoutIndex, updateLayout]);

    // ── row selection ────────────────────────────────────────────────────────
    const onSelectRow = useCallback((eventId, ev) => {
        const nextId = timelineSelectedId === eventId ? null : eventId;
        const nextType = nextId ? (isDocumentItem(ev) ? 'document' : 'event') : null;
        updateLayout(layoutIndex, { timelineSelectedId: nextId, timelineSelectedType: nextType });
    }, [timelineSelectedId, layoutIndex, updateLayout]);

    // ── row context menu ─────────────────────────────────────────────────────
    const onRowContextMenu = useCallback((e, ev) => {
        e.preventDefault();
        e.stopPropagation();
        const clickX = e.clientX;
        const clickY = e.clientY;
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        // ── Document row context menu ──
        if (isDocumentItem(ev)) {
            const openProperties = () => {
                if (ev._parentId) useStateStore.getState().update({ openedId: ev._parentId });
            };
            const onClearDates = () => {
                closeMenu('chrono-row-menu');
                const docStore = useDocumentsStore.getState();
                const doc = docStore.byId?.[ev._docId];
                if (doc) docStore.update(ev._docId, { data: { ...(doc.data || {}), start: null, end: null } });
            };
            const onAddDocToGroup = () => {
                closeMenu('chrono-row-menu');
                const docStore = useDocumentsStore.getState();
                const doc = docStore.byId?.[ev._docId];
                const currentGroups = doc?.data?.eventGroups ?? [];
                const storeAllIds = useEntitiesStore.getState().allIds || [];
                const storeById = useEntitiesStore.getState().byId || {};
                const groupSet = new Set();
                for (const id of storeAllIds) {
                    const ent = storeById[id];
                    if (!ent || ent.deleted_at) continue;
                    for (const g of (ent.data?.eventGroups ?? [])) {
                        if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                    }
                    if (ent.type === 'calendar') {
                        for (const era of (ent.data?.eras ?? [])) {
                            for (const g of (era.eventGroups ?? [])) {
                                if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                            }
                        }
                    }
                }
                const docAllIds = docStore.allIds || [];
                const docById = docStore.byId || {};
                for (const id of docAllIds) {
                    const d = docById[id];
                    if (!d || d.deleted_at) continue;
                    for (const g of (d.data?.eventGroups ?? [])) {
                        if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                    }
                }
                const allGroupNames = [...groupSet].sort();
                openMenu('chrono-doc-group-picker', {
                    type: 'timeline-group-menu',
                    position: { x: clickX, y: clickY },
                    allGroups: allGroupNames,
                    currentGroups,
                    onAssign: (groupName) => {
                        const name = groupName.trim();
                        if (!name) return;
                        const freshDoc = useDocumentsStore.getState().byId?.[ev._docId];
                        const freshGroups = freshDoc?.data?.eventGroups ?? [];
                        if (freshGroups.includes(name)) return;
                        useDocumentsStore.getState().update(ev._docId, {
                            data: { ...(freshDoc?.data || {}), eventGroups: [...freshGroups, name] }
                        });
                    },
                });
            };
            openMenu('chrono-row-menu', {
                type: 'custom-menu',
                position: { x: clickX, y: clickY },
                sections: [
                    { bottomBorder: true, options: [
                        { label: 'Properties', icon: 'info', action: openProperties },
                        { label: 'Add to Group', icon: 'label', action: onAddDocToGroup },
                    ]},
                    { options: [
                        { label: 'Clear Dates', icon: 'remove', color: colors?.red, action: onClearDates },
                    ]},
                ],
            });
            return;
        }

        // ── Normal event row context menu ──
        const openProperties = () => {
            useStateStore.getState().update({ openedId: ev.id });
        };

        const onDelete = () => {
            closeMenu('chrono-row-menu');
            openMenu('delete-entity', {
                type: 'delete-entity-menu',
                position: { x: clickX, y: clickY },
                entity: ev,
            });
        };

        const onRemoveFromCalendar = () => {
            closeMenu('chrono-row-menu');
            const entity = useEntitiesStore.getState().byId[ev.id];
            const existingIds = entity?.data?.calendarIds || [];
            const filteredIds = calendar?.id ? existingIds.filter(id => id !== calendar.id) : existingIds;
            useEntitiesStore.getState().update(ev.id, {
                data: {
                    ...entity?.data,
                    calendarIds: filteredIds,
                    start: null,
                    end: null,
                },
            });
        };

        const onAddToCalendar = () => {
            closeMenu('chrono-row-menu');
            const entity = useEntitiesStore.getState().byId[ev.id];
            const existingIds = entity?.data?.calendarIds || [];
            const allCalendars = (useEntitiesStore.getState().byType?.['calendar'] || [])
                .filter(c => !c.deleted_at && !existingIds.includes(c.id));
            if (!allCalendars.length) return;
            openMenu('add-to-calendar-menu', {
                type: 'selection-menu',
                position: { x: clickX, y: clickY },
                collection: allCalendars.map(c => ({ label: c.name || 'Unnamed Calendar', value: c.id })),
                onSelect: (item) => {
                    const freshEntity = useEntitiesStore.getState().byId[ev.id];
                    const currentIds = freshEntity?.data?.calendarIds || [];
                    if (currentIds.includes(item.value)) return;
                    useEntitiesStore.getState().update(ev.id, {
                        data: {
                            ...(freshEntity?.data || {}),
                            calendarIds: [...currentIds, item.value]
                        }
                    });
                }
            });
        };

        const onAddToGroup = () => {
            closeMenu('chrono-row-menu');
            const entity = useEntitiesStore.getState().byId[ev.id];
            const currentGroups = entity?.data?.eventGroups ?? [];
            const storeAllIds = useEntitiesStore.getState().allIds || [];
            const storeById = useEntitiesStore.getState().byId || {};
            const groupSet = new Set();
            for (const id of storeAllIds) {
                const ent = storeById[id];
                if (!ent || ent.deleted_at) continue;
                for (const g of (ent.data?.eventGroups ?? [])) {
                    if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                }
                if (ent.type === 'calendar') {
                    for (const era of (ent.data?.eras ?? [])) {
                        for (const g of (era.eventGroups ?? [])) {
                            if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                        }
                    }
                }
            }
            const allGroupNames = [...groupSet].sort();
            openMenu('chrono-event-group-picker', {
                type: 'timeline-group-menu',
                position: { x: clickX, y: clickY },
                allGroups: allGroupNames,
                currentGroups,
                onAssign: (groupName) => {
                    const name = groupName.trim();
                    if (!name) return;
                    const freshEntity = useEntitiesStore.getState().byId[ev.id];
                    const freshGroups = freshEntity?.data?.eventGroups ?? [];
                    if (freshGroups.includes(name)) return;
                    useEntitiesStore.getState().update(ev.id, {
                        data: { ...(freshEntity?.data || {}), eventGroups: [...freshGroups, name] }
                    });
                },
            });
        };

        openMenu('chrono-row-menu', {
            type: 'custom-menu',
            position: { x: clickX, y: clickY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Properties', icon: 'info', action: openProperties },
                    { label: 'Add to Group', icon: 'label', action: onAddToGroup },
                    { label: 'Add to Calendar', icon: 'calendar', action: onAddToCalendar },
                ]},
                { options: [
                    { label: 'Remove from Calendar', icon: 'remove', action: onRemoveFromCalendar },
                    { label: 'Delete Event', icon: 'delete', color: colors?.red, action: onDelete },
                ]},
            ],
        });
    }, [colors, calendar]);

    // ── column header context menu ───────────────────────────────────────────
    const onColumnContextMenu = useCallback((e, col) => {
        e.preventDefault();
        e.stopPropagation();
        const clickX = e.clientX;
        const clickY = e.clientY;
        const openMenu = useMenuStore.getState().openRoot;

        const sortAsc = () => updateLayout(layoutIndex, { chronologySortCol: col.id, chronologySortDir: 'asc' });
        const sortDesc = () => updateLayout(layoutIndex, { chronologySortCol: col.id, chronologySortDir: 'desc' });

        const hideColumn = () => {
            if (col.removable === false) return;
            const next = columns.filter(c => c.id !== col.id);
            commitColumns(next);
        };

        const visibleIds = new Set(columns.map(c => c.id));
        const hiddenCols = AVAILABLE_COLUMNS.filter(c => !visibleIds.has(c.id));

        const addColumnOptions = hiddenCols.map(c => ({
            label: c.name,
            action: () => commitColumns([...columns, { ...c }]),
        }));

        const sections = [
            { bottomBorder: true, options: [
                { label: 'Sort Ascending', icon: 'arrow_upward', action: sortAsc },
                { label: 'Sort Descending', icon: 'arrow_downward', action: sortDesc },
            ]},
        ];

        if (col.removable !== false) {
            sections.push({ bottomBorder: addColumnOptions.length > 0, options: [
                { label: 'Hide Column', icon: 'visibility_off', action: hideColumn },
            ]});
        }

        if (addColumnOptions.length > 0) {
            sections.push({ options: addColumnOptions });
        }

        sections.push({ options: [
            { label: 'Reset Columns', icon: 'restart_alt', action: () => commitColumns([...DEFAULT_COLUMNS]) },
        ]});

        openMenu('chrono-column-menu', {
            type: 'custom-menu',
            position: { x: clickX, y: clickY },
            sections,
        });
    }, [columns, commitColumns, layoutIndex, updateLayout]);

    // ── create event ─────────────────────────────────────────────────────────
    const createEvent = useCallback(() => {
        const dateState = useStateStore.getState().state?.layouts?.[layoutIndex]?.date;
        const dateObj = {
            day: dateState?.day ?? 1,
            ...(dateState?.intercalaryId
                ? { intercalaryId: dateState.intercalaryId }
                : { month: dateState?.month ?? 0 }
            ),
            year: dateState?.year ?? (calendar?.data?.startYear ?? 0),
        };
        const abs = toUniversalAbs(calendar, dateObj);

        const newEntity = useEntitiesStore.getState().create({
            id: ID(),
            type: 'event',
            name: 'New Event',
            data: {
                calendarIds: [calendar.id],
                start: { ...dateObj, abs, type: 'date' },
            },
        });

        updateLayout(layoutIndex, {
            timelineSelectedId: newEntity.id,
            timelineSelectedType: 'event',
        });
    }, [calendar, layoutIndex, updateLayout]);

    // ── total width for the table ────────────────────────────────────────────
    const totalWidth = useMemo(
        () => columns.reduce((sum, c) => sum + (widthByCol[c.id] ?? c.width), 0),
        [columns, widthByCol]
    );

    // ── render ───────────────────────────────────────────────────────────────
    return (
        <Column style={{ flexGrow: 1, overflow: 'hidden' }}>
            <div style={{
                flexGrow: 1,
                overflow: 'auto',
                scrollbarWidth: 'thin',
            }}>
                <table style={{
                    tableLayout: 'fixed',
                    width: 'max-content',
                    minWidth: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '0.85em',
                }}>
                    <colgroup>
                        {columns.map(col => (
                            <col key={col.id} style={{ width: widthByCol[col.id] ?? col.width }} />
                        ))}
                    </colgroup>

                    {/* header */}
                    <thead>
                        <tr>
                            {columns.map(col => (
                                <ChronologyHeaderCell
                                    key={col.id}
                                    col={col}
                                    sortCol={sortCol}
                                    sortDir={sortDir}
                                    colors={colors}
                                    onSort={onSort}
                                    onResizeStart={onResizeStart}
                                    onContextMenu={onColumnContextMenu}
                                />
                            ))}
                        </tr>
                    </thead>

                    {/* body */}
                    <tbody>
                        {events.map(ev => (
                            <ChronologyRow
                                key={ev.id}
                                event={ev}
                                calendar={calendar}
                                columns={columns}
                                colors={colors}
                                byId={byId}
                                isSelected={timelineSelectedId === ev.id}
                                getEntityColor={getEntityColor}
                                onSelect={onSelectRow}
                                onContextMenu={onRowContextMenu}
                                updateEntity={updateEntity}
                            />
                        ))}
                    </tbody>
                </table>

                {/* create event row */}
                <Row
                    style={{
                        padding: '6px 12px',
                        cursor: 'pointer',
                        color: colors?.text_dark,
                        fontSize: '0.85em',
                        gap: 5,
                        alignItems: 'center',
                        minWidth: totalWidth,
                    }}
                    onClick={createEvent}
                >
                    <Icon value='add' size='1em' style={{ opacity: 0.6 }} />
                    <span style={{ opacity: 0.6 }}>Add Event</span>
                </Row>
            </div>
        </Column>
    );
};

// ══════════════════════════════════════════════════════════════════════════════
// ── HEADER CELL ─────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const ChronologyHeaderCell = React.memo(function ChronologyHeaderCell({
    col, sortCol, sortDir, colors, onSort, onResizeStart, onContextMenu,
}) {
    return (
        <th
            style={{
                position: 'sticky', top: 0, zIndex: 2,
                background: colors?.bg2,
                color: colors?.text,
                fontWeight: 600,
                padding: '6px 8px',
                textAlign: 'left',
                whiteSpace: 'nowrap',
                borderBottom: `2px solid ${colors?.bg}`,
                cursor: 'pointer',
                userSelect: 'none',
            }}
            onClick={() => onSort(col.id)}
            onContextMenu={(e) => onContextMenu(e, col)}
        >
            <Row style={{ alignItems: 'center', gap: 4 }}>
                <span>{col.name}</span>
                <GSpacer />
                {sortCol === col.id && (
                    <Icon
                        value={sortDir === 'asc' ? 'up' : 'down'}
                        size='0.9em'
                        style={{ opacity: 0.8 }}
                    />
                )}
                {/* resize handle */}
                <div
                    style={{
                        position: 'absolute', right: 0, top: 0, bottom: 0,
                        width: 6, cursor: 'col-resize',
                        zIndex: 3,
                    }}
                    onPointerDown={(e) => { e.stopPropagation(); onResizeStart(e, col.id); }}
                    onClick={(e) => e.stopPropagation()}
                />
            </Row>
        </th>
    );
});

// ══════════════════════════════════════════════════════════════════════════════
// ── ROW ─────────────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const ChronologyRow = React.memo(function ChronologyRow({
    event, calendar, columns, colors, byId, isSelected,
    getEntityColor, onSelect, onContextMenu, updateEntity,
}) {
    return (
        <tr
            style={{
                background: isSelected ? (colors?.bg3 + '80') : 'transparent',
                cursor: 'pointer',
                transition: 'background 0.1s',
            }}
            onClick={() => onSelect(event.id, event)}
            onContextMenu={(e) => onContextMenu(e, event)}
        >
            {columns.map(col => (
                <td
                    key={col.id}
                    style={{
                        padding: '4px 8px',
                        borderBottom: `1px solid ${colors?.bg1}`,
                        verticalAlign: 'top',
                        overflow: 'hidden',
                    }}
                >
                    <CellRenderer
                        colId={col.id}
                        event={event}
                        calendar={calendar}
                        colors={colors}
                        byId={byId}
                        entityColor={getEntityColor(event)}
                        updateEntity={updateEntity}
                    />
                </td>
            ))}
        </tr>
    );
});

// ══════════════════════════════════════════════════════════════════════════════
// ── CELL RENDERER ───────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const CellRenderer = React.memo(function CellRenderer({ colId, event, calendar, colors, byId, entityColor, updateEntity }) {
    switch (colId) {
        case 'name':        return <NameCell event={event} colors={colors} entityColor={entityColor} updateEntity={updateEntity} />;
        case 'startDate':   return <DateCell event={event} calendar={calendar} colors={colors} updateEntity={updateEntity} which='start' />;
        case 'endDate':     return <DateCell event={event} calendar={calendar} colors={colors} updateEntity={updateEntity} which='end' />;
        case 'calendars':   return <CalendarsCell event={event} byId={byId} colors={colors} />;
        case 'groups':      return <GroupsCell event={event} colors={colors} />;
        case 'description': return <DescriptionCell event={event} colors={colors} />;
        default:            return null;
    }
});

// ══════════════════════════════════════════════════════════════════════════════
// ── CELL: Name ──────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const NameCell = React.memo(function NameCell({ event, colors, entityColor, updateEntity }) {
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(event.name || '');

    useEffect(() => setName(event.name || ''), [event.name]);

    const commit = useCallback(() => {
        setEditing(false);
        const trimmed = name.trim();
        if (trimmed && trimmed !== event.name) {
            updateEntity(event.id, { name: trimmed });
        }
    }, [name, event.id, event.name, updateEntity]);

    if (editing) {
        return (
            <Input
                value={name}
                onChange={setName}
                onBlur={commit}
                blurOnEnter
                autoFocus
                style={{
                    width: '100%', border: 'none',
                    background: colors?.bg1, padding: '2px 4px',
                    fontSize: 'inherit',
                }}
                onMouseDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
            />
        );
    }

    return (
        <Row
            style={{ alignItems: 'center', gap: 6, minHeight: 24 }}
            onDoubleClick={(e) => { e.stopPropagation(); setEditing(true); }}
        >
            <Icon value={event.subtype} value2={event.type || 'entity'} size='1em'
                color={entityColor} selected={true} fillOnHover={true} style={{ flexShrink: 0 }} />
            <span style={{
                color: colors?.text,
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>
                {event.name || 'Unnamed'}
            </span>
        </Row>
    );
});

// ══════════════════════════════════════════════════════════════════════════════
// ── CELL: Date (Start / End) ────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const DateCell = React.memo(function DateCell({ event, calendar, colors, updateEntity, which }) {
    const dateValue = which === 'start' ? event.data?.start : event.data?.end;

    const onUpdateDate = useCallback((patch) => {
        const existing = which === 'start' ? event.data?.start : event.data?.end;
        const newDate = { ...existing, ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 }),
        });

        if (which === 'start') {
            const updatedData = { ...event.data, start: { ...newDate, abs: newAbs } };
            if (event.data?.end && newAbs != null) {
                const endAbs = event.data.end.abs;
                if (endAbs != null && newAbs > endAbs) updatedData.end = null;
            }
            updateEntity(event.id, { data: updatedData });
        } else {
            if (event.data?.start && newAbs != null) {
                const startAbs = event.data.start.abs;
                if (startAbs != null && newAbs < startAbs) {
                    updateEntity(event.id, { data: { ...event.data, end: null } });
                    return;
                }
            }
            updateEntity(event.id, { data: { ...event.data, end: { ...newDate, abs: newAbs } } });
        }
    }, [event.id, event.data, calendar, which, updateEntity]);

    const addEndDate = useCallback(() => {
        updateEntity(event.id, {
            data: {
                ...event.data,
                end: {
                    type: 'date',
                    day: event.data?.start?.day ?? 1,
                    ...(event.data?.start?.intercalaryId
                        ? { intercalaryId: event.data.start.intercalaryId }
                        : { month: event.data?.start?.month ?? 0 }),
                    year: event.data?.start?.year ?? 0,
                },
            },
        });
    }, [event.id, event.data, updateEntity]);

    if (!dateValue) {
        if (which === 'end') {
            return (
                <Row
                    style={{ alignItems: 'center', gap: 4, color: colors?.text_dark, opacity: 0.5, cursor: 'pointer', minHeight: 24 }}
                    onClick={(e) => { e.stopPropagation(); addEndDate(); }}
                >
                    <Icon value='add' size='0.9em' />
                    <span style={{ fontSize: '0.85em' }}>Add end</span>
                </Row>
            );
        }
        return <span style={{ color: colors?.text_dark, opacity: 0.4 }}>&#x2014;</span>;
    }

    return (
        <Column style={{ gap: 2 }} onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
            <DateInput value={dateValue} onUpdate={onUpdateDate} colors={colors} calendar={calendar} borderColor={colors?.bg} />
            <TimeInput value={dateValue} onUpdate={onUpdateDate} colors={colors} calendar={calendar} borderColor={colors?.bg} />
        </Column>
    );
});

// ══════════════════════════════════════════════════════════════════════════════
// ── CELL: Calendars ─────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const CalendarsCell = React.memo(function CalendarsCell({ event, byId, colors }) {
    const calendarIds = event.data?.calendarIds || EMPTY_ARRAY;

    const allCalendars = useMemo(() => {
        const store = useEntitiesStore.getState();
        const result = [];
        for (const id of (store.allIds || [])) {
            const ent = store.byId?.[id];
            if (ent && ent.type === 'calendar' && !ent.deleted_at) result.push(ent);
        }
        return result;
    }, []);

    const addCalendar = useCallback((e) => {
        e.stopPropagation();
        const available = allCalendars.filter(c => !calendarIds.includes(c.id));
        if (available.length === 0) return;

        const openMenu = useMenuStore.getState().openRoot;
        openMenu('chrono-calendar-picker', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{
                options: available.map(cal => ({
                    label: cal.name || 'Unnamed Calendar',
                    icon: 'calendar',
                    action: () => {
                        const entity = useEntitiesStore.getState().byId[event.id];
                        const current = entity?.data?.calendarIds || [];
                        if (current.includes(cal.id)) return;
                        useEntitiesStore.getState().update(event.id, {
                            data: { ...(entity?.data || {}), calendarIds: [...current, cal.id] },
                        });
                    },
                })),
            }],
        });
    }, [event.id, calendarIds, allCalendars]);

    const removeCalendar = useCallback((calId) => {
        const entity = useEntitiesStore.getState().byId[event.id];
        const current = entity?.data?.calendarIds || [];
        if (current.length <= 1) return; // keep at least one calendar
        useEntitiesStore.getState().update(event.id, {
            data: { ...(entity?.data || {}), calendarIds: current.filter(id => id !== calId) },
        });
    }, [event.id]);

    return (
        <Row style={{ flexWrap: 'wrap', gap: 3, alignItems: 'center', minHeight: 24 }}
             onClick={e => e.stopPropagation()}>
            {calendarIds.map(id => {
                const cal = byId?.[id];
                return (
                    <Row key={id} style={{
                        background: colors?.bg2, borderRadius: 3,
                        padding: '1px 6px', alignItems: 'center', gap: 3,
                        fontSize: '0.82em', color: colors?.text,
                    }}>
                        <span>{cal?.name || '???'}</span>
                        {calendarIds.length > 1 && (
                            <Icon value='close' size='0.7em'
                                style={{ cursor: 'pointer', opacity: 0.6 }}
                                onClick={(e) => { e.stopPropagation(); removeCalendar(id); }}
                            />
                        )}
                    </Row>
                );
            })}
            <Icon value='add' size='0.85em'
                style={{ opacity: 0.5, cursor: 'pointer' }}
                hvBg={colors?.bg2}
                onClick={addCalendar}
            />
        </Row>
    );
});

// ══════════════════════════════════════════════════════════════════════════════
// ── CELL: Groups ────────────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const GroupsCell = React.memo(function GroupsCell({ event, colors }) {
    const groups = event.data?.eventGroups || EMPTY_ARRAY;
    const isDoc = isDocumentItem(event);

    const allGroupNames = useMemo(() => {
        const store = useEntitiesStore.getState();
        const set = new Set();
        for (const id of (store.allIds || [])) {
            const ent = store.byId?.[id];
            for (const g of (ent?.data?.eventGroups || [])) set.add(g);
        }
        // Include groups from documents too
        const docStore = useDocumentsStore.getState();
        for (const id of (docStore.allIds || [])) {
            const d = docStore.byId?.[id];
            if (!d || d.deleted_at) continue;
            for (const g of (d.data?.eventGroups || [])) {
                if (typeof g === 'string' && g.trim()) set.add(g.trim());
            }
        }
        return [...set].sort();
    }, []);

    const addGroup = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('timeline-group-picker', {
            type: 'timeline-group-menu',
            position: { x: e.clientX, y: e.clientY },
            allGroups: allGroupNames,
            currentGroups: groups,
            onAssign: (name) => {
                if (isDoc) {
                    const docStore = useDocumentsStore.getState();
                    const doc = docStore.byId?.[event._docId];
                    const current = doc?.data?.eventGroups || [];
                    if (current.includes(name)) return;
                    docStore.update(event._docId, {
                        data: { ...(doc?.data || {}), eventGroups: [...current, name] },
                    });
                } else {
                    const entity = useEntitiesStore.getState().byId[event.id];
                    const current = entity?.data?.eventGroups || [];
                    if (current.includes(name)) return;
                    useEntitiesStore.getState().update(event.id, {
                        data: { ...(entity?.data || {}), eventGroups: [...current, name] },
                    });
                }
            },
        });
    }, [event.id, event._docId, isDoc, groups, allGroupNames]);

    const removeGroup = useCallback((name) => {
        if (isDoc) {
            const docStore = useDocumentsStore.getState();
            const doc = docStore.byId?.[event._docId];
            const current = doc?.data?.eventGroups || [];
            docStore.update(event._docId, {
                data: { ...(doc?.data || {}), eventGroups: current.filter(g => g !== name) },
            });
        } else {
            const entity = useEntitiesStore.getState().byId[event.id];
            const current = entity?.data?.eventGroups || [];
            useEntitiesStore.getState().update(event.id, {
                data: { ...(entity?.data || {}), eventGroups: current.filter(g => g !== name) },
            });
        }
    }, [event.id, event._docId, isDoc]);

    return (
        <Row style={{ flexWrap: 'wrap', gap: 3, alignItems: 'center', minHeight: 24 }}
             onClick={e => e.stopPropagation()}>
            {groups.map(g => (
                <Row key={g} style={{
                    background: colors?.bg2, borderRadius: 3,
                    padding: '1px 6px', alignItems: 'center', gap: 3,
                    fontSize: '0.82em', color: colors?.text,
                }}>
                    <span>{g}</span>
                    <Icon value='close' size='0.7em'
                        style={{ cursor: 'pointer', opacity: 0.6 }}
                        onClick={(e) => { e.stopPropagation(); removeGroup(g); }}
                    />
                </Row>
            ))}
            <Icon value='add' size='0.85em'
                style={{ opacity: 0.5, cursor: 'pointer' }}
                hvBg={colors?.bg2}
                onClick={addGroup}
            />
        </Row>
    );
});

// ══════════════════════════════════════════════════════════════════════════════
// ── CELL: Description ───────────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
const DescriptionCell = React.memo(function DescriptionCell({ event, colors }) {
    const descRef = useRef(null);
    const getEntityColor = useGetEntityColor(colors);

    const description = useMemo(() => event.data?.description || '', [event.data?.description]);

    const handleUpdate = useCallback((_, patch) => {
        useEntitiesStore.getState().update(event.id, {
            data: { ...(event.data || {}), description: patch.content },
        });
    }, [event.id, event.data]);

    const resolveMention = useMentionResolver(colors, getEntityColor);
    useMentionsOnSectionsChange(descRef, description, resolveMention);

    return (
        <Column ref={descRef}
            style={{ minHeight: 24 }}
            onClick={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
        >
            <ParagraphSection
                section={{ id: `desc-${event.id}`, content: description }}
                updateSection={handleUpdate}
                isIsolated={true}
                padding={'2px 4px'}
                fontSize={13}
                colors={colors}
                entityId={event.id}
            />
        </Column>
    );
});
