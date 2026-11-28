import { useEffect, useRef, useState } from "react";
import { useDocumentsStore } from "../../../stores/useDocumentsStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";

/**
 * Build a unique fingerprint key from an array of document wrapper objects
 * so we can cheaply tell when the list has changed.
 */
function buildDocKey(docs) {
    if (!docs || docs.length === 0) return '';
    return docs.map(d => `${d.id}:${d._updatedAt ?? 0}`).join('|');
}

/**
 * Wraps a document into a shape compatible with calendar/timeline event items.
 *
 * The returned object looks enough like an entity to pass through
 * EventBar, EventChip, EventItem, and row-assignment with a
 * `_sourceType: 'document'` discriminator for branching rendering/logic.
 */
function wrapDocument(doc) {
    const parentEntity = useEntitiesStore.getState().byId?.[doc.parent_id];
    return {
        id:          doc.id,
        name:        doc.title || 'Untitled Document',
        type:        'document',
        subtype:     null,
        _sourceType: 'document',
        _docId:      doc.id,
        _parentId:   doc.parent_id,
        _parentName: parentEntity?.name ?? null,
        _updatedAt:  doc.updated_at ?? 0,
        data: {
            start:       doc.data?.start ?? null,
            end:         doc.data?.end   ?? null,
            calendarIds: [],        // documents appear on ALL calendars
            eventGroups: doc.data?.eventGroups ?? [],
            color:       null,
            description: '',
            timelineRows: doc.data?.timelineRows ?? {},
        },
    };
}

/**
 * Hook: subscribe to useDocumentsStore and return an array of
 * calendar-event-shaped wrappers for all documents that have a valid
 * start date (data.start.abs != null).
 *
 * @param {boolean} showDocuments - When false, returns empty array.
 * @returns {Array} Normalized document wrappers.
 */
export function useCalendarDocuments(showDocuments) {
    const [docs, setDocs] = useState(() => {
        if (!showDocuments) return [];
        return buildDocsList();
    });
    const prevKeyRef = useRef('');

    useEffect(() => {
        if (!showDocuments) {
            setDocs([]);
            prevKeyRef.current = '';
            return;
        }

        // Compute initial
        const init = buildDocsList();
        prevKeyRef.current = buildDocKey(init);
        setDocs(init);

        const unsub = useDocumentsStore.subscribe(() => {
            const next = buildDocsList();
            const key = buildDocKey(next);
            if (key !== prevKeyRef.current) {
                prevKeyRef.current = key;
                setDocs(next);
            }
        });
        return unsub;
    }, [showDocuments]);

    return docs;
}

function buildDocsList() {
    const { allIds, byId } = useDocumentsStore.getState();
    const result = [];
    for (const id of (allIds || [])) {
        const doc = byId[id];
        if (!doc || doc.deleted_at != null) continue;
        if (doc.data?.start?.abs == null) continue;
        result.push(wrapDocument(doc));
    }
    return result;
}

/**
 * Utility: check if an item is a document wrapper (vs a real entity).
 */
export function isDocumentItem(item) {
    return item?._sourceType === 'document';
}
