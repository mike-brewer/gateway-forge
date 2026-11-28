import { useCallback, useMemo } from "react"
import { Column } from "../../common/dom"
import { NetworkToolbar } from "./NetworkToolbar"
import { useStateStore } from "../../stores/useStateStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { ForceGraph2D } from "./ForceGraph2D";


const DRAG_MIME = "text/plain";
const DRAG_PREFIX = "entity:";
const DATA_KEY = "entityId";
const STATIC_ARRAY = [];


const containerStyle = {position: 'relative', flexGrow: 1, overflow: 'hidden'};



export const NetworkWorkspace = ({ layoutIndex, colors, entityId, resizeDeps }) => {
    const updateLayout = useStateStore((s) => s.updateLayout);
    const relationType = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.networkRelationType ?? 'contains');
    const showDocuments = useStateStore((s) => !!s.state?.layouts?.[layoutIndex]?.networkShowDocuments);
    const hideUnconnected = useStateStore((s) => !!s.state?.layouts?.[layoutIndex]?.networkHideUnconnected);
    const filterTypes = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.networkFilterTypes ?? STATIC_ARRAY);
    const filterSubtypes = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.networkFilterSubtypes ?? STATIC_ARRAY);
    const fontFamily = useStateStore((s) => s.state?.ui?.fontFamily);
    
    const handleDrop = useCallback((e) => {
        e.preventDefault();

        const raw = e.dataTransfer.getData(DRAG_MIME) || "";
        if (!raw.startsWith(DRAG_PREFIX)) return;

        const draggedId = raw.slice(DRAG_PREFIX.length);
        if (!draggedId) return;


        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened ?? STATIC_ARRAY;

        const next = [draggedId, ...recent.filter((id) => id !== draggedId)].filter(Boolean);
        updateLayout(layoutIndex, { entityId: draggedId, recentlyOpened: next });
    }, [updateLayout, layoutIndex]);


    const entityAllIds = useEntitiesStore((s) => s.allIds);
    const entitiesById = useEntitiesStore((s) => s.byId);
    const docAllIds = useDocumentsStore((s) => s.allIds);
    const docsById = useDocumentsStore((s) => s.byId);
    const relationsByType = useRelationsStore((s) => s.byType);

    const nodes = useMemo(() => {
        const entityNodes = entityAllIds.map((id) => entitiesById[id]).filter((e) => e && !e.deleted_at);
        if (!showDocuments) return entityNodes;

        const docNodes = docAllIds.map((id) => docsById[id]).filter((d) => d && !d.deleted_at).map((d) => ({
            id: d.id,
            name: d.title || 'Untitled',
            type: 'document',
            data: { ...d.data, color: d.data?.color || 'orange' },
            _isDocument: true,
            _parentId: d.parent_id
        }));
        return [...entityNodes, ...docNodes];
    }, [showDocuments, entityAllIds, entitiesById, docAllIds, docsById]);

    const links = useMemo(() => {
        const baseLinks = (relationsByType[relationType] || []).filter((r) => !r.deleted_at);
        if (!showDocuments) return baseLinks;

        const combined = [...baseLinks];

        // Add synthetic parent links so each document connects to its parent entity
        const entityIdSet = new Set(entityAllIds);
        for (const docId of docAllIds) {
            const doc = docsById[docId];
            if (!doc || doc.deleted_at || !doc.parent_id) continue;
            if (!entityIdSet.has(doc.parent_id)) continue;
            combined.push({
                id: `_doc-parent-${docId}`,
                source: doc.parent_id,
                target: docId,
                type: '_document_parent',
                _synthetic: true,
            });
        }

        return combined;
    }, [relationsByType, relationType, showDocuments, entityAllIds, docAllIds, docsById]);

    // Apply entity type / subtype filters (multi-select)
    const typeFilteredNodes = useMemo(() => {
        if (!filterTypes.length) return nodes;
        return nodes.filter((n) => {
            if (n._isDocument) return true; // documents pass through type filters
            if (!filterTypes.includes(n.type)) return false;
            if (filterSubtypes.length && !filterSubtypes.includes(n.subtype)) return false;
            return true;
        });
    }, [nodes, filterTypes, filterSubtypes]);

    const filteredNodes = useMemo(() => {
        if (!hideUnconnected) return typeFilteredNodes;
        const connectedIds = new Set();
        for (const l of links) {
            const src = typeof l.source === 'object' ? l.source?.id : l.source;
            const tgt = typeof l.target === 'object' ? l.target?.id : l.target;
            if (src) connectedIds.add(src);
            if (tgt) connectedIds.add(tgt);
        }
        return typeFilteredNodes.filter((n) => connectedIds.has(n.id));
    }, [typeFilteredNodes, links, hideUnconnected]);

    

    return <Column style={containerStyle} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
        <NetworkToolbar layoutIndex={layoutIndex} colors={colors} />
        <ForceGraph2D nodes={filteredNodes} links={links} colors={colors} fontFamily={fontFamily}
            entityId={entityId}
            relationType={relationType}
            onNodeClick={(n) => {
                if (n._isDocument) {
                    updateLayout(layoutIndex, { entityId: n._parentId, documentId: n.id });
                } else {
                    updateLayout(layoutIndex, { entityId: n.id });
                }
            }}
        />
    </Column>
}