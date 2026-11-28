import { useCallback, useMemo } from "react";
import { GSpacer, Icon, Row } from "../../common/dom";
import { useMenuStore } from "../../stores/useMenuStore";
import { useLayoutState, useStateStore } from "../../stores/useStateStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useRelationsStore } from "../../stores/useRelationsStore";




const DEFAULT_RELATION_TYPE = 'next';

export const NavigationBar = ({ colors, doc, updateEditor, layoutIndex, entityId }) => {
    const documentById = useDocumentsStore((s) => s.byId);
    const allDocIds = useDocumentsStore((s) => s.allIds);
    const entityById = useEntitiesStore((s) => s.byId);

    const relById = useRelationsStore((s) => s.byId);
    const byTypeBySource = useRelationsStore((s) => s.byTypeBySource);
    const byTypeByTarget = useRelationsStore((s) => s.byTypeByTarget);

    const layout = useLayoutState(layoutIndex);
    const relationType = layout?.navigationRelationType || DEFAULT_RELATION_TYPE;

    // ── Resolve source docs (relations where current doc is TARGET → show their sources on LEFT)
    const sourceDocs = useMemo(() => {
        const relIds = byTypeByTarget?.[relationType]?.[doc?.id] || [];
        return relIds
            .map((rId) => relById[rId])
            .filter((r) => r && !r.deleted_at)
            .map((r) => documentById[r.source])
            .filter((d) => d && !d.deleted_at);
    }, [byTypeByTarget, relationType, doc?.id, relById, documentById]);

    // ── Resolve target docs (relations where current doc is SOURCE → show their targets on RIGHT)
    const targetDocs = useMemo(() => {
        const relIds = byTypeBySource?.[relationType]?.[doc?.id] || [];
        return relIds
            .map((rId) => relById[rId])
            .filter((r) => r && !r.deleted_at)
            .map((r) => documentById[r.target])
            .filter((d) => d && !d.deleted_at);
    }, [byTypeBySource, relationType, doc?.id, relById, documentById]);

    const getDocLabel = useCallback((d) => {
        const entity = entityById[d?.parent_id];
        const entityName = entity?.name || '';
        return entityName ? `${entityName} — ${d?.title || 'Untitled'}` : `${d?.title || 'Untitled'}`;
    }, [entityById]);

    const navigateToDoc = useCallback((d) => {
        const entity = entityById[d?.parent_id];
        if (!entity) return;
        const updateLayoutFn = useStateStore.getState().updateLayout;
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened || [];
        const currentOpened = l?.openedDocuments || {};
        updateLayoutFn(layoutIndex, {
            entityId: entity.id,
            recentlyOpened: [entity.id, ...recent.filter((id) => id !== entity.id)],
            openedDocuments: { ...currentOpened, [entity.id]: d.id }
        });
    }, [entityById, layoutIndex]);

    // ── Remove a relation linking doc to targetDocId (or sourceDocId)
    const removeRelation = useCallback((side, linkedDocId) => {
        const relsStore = useRelationsStore.getState();
        let relIds;
        if (side === 'source') {
            // We're removing a source relation (current doc is target, linkedDocId is source)
            relIds = relsStore.byTypeByTarget?.[relationType]?.[doc?.id] || [];
        } else {
            // We're removing a target relation (current doc is source, linkedDocId is target)
            relIds = relsStore.byTypeBySource?.[relationType]?.[doc?.id] || [];
        }
        const rel = relIds
            .map((rId) => relsStore.byId[rId])
            .find((r) => {
                if (!r || r.deleted_at) return false;
                return side === 'source' ? r.source === linkedDocId : r.target === linkedDocId;
            });
        if (rel) {
            relsStore.hardDelete([rel.id]);
        }
    }, [relationType, doc?.id]);

    // ── Add a new relation
    const openAddPicker = useCallback((e, side) => {
        const openMenu = useMenuStore.getState().openRoot;

        // Read fresh state at call time to avoid stale closures
        const docStore = useDocumentsStore.getState();
        const relsStore = useRelationsStore.getState();
        const currentAllDocIds = docStore.allIds || [];
        const currentDocById = docStore.byId || {};
        const currentRelById = relsStore.byId || {};

        // Gather already-linked doc IDs to exclude from the picker (skip deleted relations)
        const sourceRelIds = relsStore.byTypeByTarget?.[relationType]?.[doc?.id] || [];
        const targetRelIds = relsStore.byTypeBySource?.[relationType]?.[doc?.id] || [];
        const linkedSourceIds = sourceRelIds
            .map((rId) => currentRelById[rId])
            .filter((r) => r && !r.deleted_at)
            .map((r) => r.source)
            .filter(Boolean);
        const linkedTargetIds = targetRelIds
            .map((rId) => currentRelById[rId])
            .filter((r) => r && !r.deleted_at)
            .map((r) => r.target)
            .filter(Boolean);
        const excludeIds = new Set([doc?.id, ...linkedSourceIds, ...linkedTargetIds]);

        const options = currentAllDocIds
            .map((id) => currentDocById[id])
            .filter((d) => d && !d.deleted_at && !excludeIds.has(d.id))
            .map((d) => ({
                label: getDocLabel(d),
                icon: 'document',
                action: () => {
                    const relsStore = useRelationsStore.getState();
                    if (side === 'source') {
                        // Add relation: linkedDoc → current doc (linkedDoc is source, current doc is target)
                        relsStore.create({
                            type: relationType,
                            source: d.id,
                            target: doc.id,
                        });
                    } else {
                        // Add relation: current doc → linkedDoc (current doc is source, linkedDoc is target)
                        relsStore.create({
                            type: relationType,
                            source: doc.id,
                            target: d.id,
                        });
                    }
                    useMenuStore.getState().closeGroup('nav-add-menu');
                }
            }));

        openMenu('nav-add-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ bottomBorder: false, options }]
        });
    }, [doc, relationType, getDocLabel]);

    const openRemoveMenu = useCallback((e, side, d) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('nav-remove-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { bottomBorder: false, options: [
                    { label: 'Remove Link', icon: 'delete', color: colors?.red, action: () => {
                        removeRelation(side, d.id);
                        closeMenu('nav-remove-menu');
                        closeMenu('nav-multi-menu');
                        closeMenu('nav-add-menu');
                    }}
                ]}
            ]
        });
    }, [removeRelation, colors?.red]);

    const openMultiMenu = useCallback((e, side, docs) => {
        const openMenu = useMenuStore.getState().openRoot;

        const navOptions = docs.map((d) => ({
            label: getDocLabel(d),
            icon: 'document',
            icon2: 'options',
            action: () => {
                navigateToDoc(d);
                useMenuStore.getState().closeGroup('nav-multi-menu');
            },
            action2: (e2) => openRemoveMenu(e2, side, d),
        }));

        openMenu('nav-multi-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { bottomBorder: false, options: navOptions }
            ]
        });
    }, [getDocLabel, navigateToDoc, openRemoveMenu]);

    return <Row style={{ padding: 5, gap: 2, flexShrink: 0, fontSize: '0.8em', background: colors?.bg1, borderTop: `2px solid ${colors?.bg}` }}>
        <Row style={{maxWidth: '40%', minWidth: 0, overflow: 'hidden', flexShrink: 1, gap: 2, borderRadius: 5}}>
                
            {/* ── SOURCE side (left): docs that point TO this doc via relations ── */}
            {sourceDocs.length === 1 && (
                <Icon value='left' label={getDocLabel(sourceDocs[0])} style={{ padding: '4px 8px', minWidth: 0, flexShrink: 1 }}
                    bg={colors?.bg2} hvBg={colors?.bg3}
                    onClick={() => navigateToDoc(sourceDocs[0])}
                    onContextMenu={(e) => { e.preventDefault(); openRemoveMenu(e, 'source', sourceDocs[0]); }} />
            )}
            {sourceDocs.length > 1 && (
                <Icon value='left' label={String(sourceDocs.length)} style={{ padding: '4px 8px' }}
                    bg={colors?.bg2} hvBg={colors?.bg3}
                    onClick={(e) => openMultiMenu(e, 'source', sourceDocs)} />
            )}
            
            <Icon value='add' style={{ padding: 5 }} iconSize='1.4em'
                bg={colors?.bg2} hvBg={colors?.bg3} title="Add source document"
                onClick={(e) => openAddPicker(e, 'source')} />
        </Row>
        
        
        <GSpacer />

        {/* ── Relation type selector (center) ── */}
    

        <GSpacer />

        <Row style={{maxWidth: '40%', minWidth: 0, overflow: 'hidden', flexShrink: 1, gap: 2, borderRadius: 5}}>
            {/* ── TARGET side (right): docs this doc points TO via relations ── */}
            <Icon value='add' style={{ padding: 5 }} iconSize='1.4em'
                bg={colors?.bg2} hvBg={colors?.bg3} title="Add target document"
                onClick={(e) => openAddPicker(e, 'target')} />
                
            {targetDocs.length === 1 && (
                <Icon value='right' flip={true} label={getDocLabel(targetDocs[0])} style={{ padding: '4px 8px', minWidth: 0, flexShrink: 1 }}
                    bg={colors?.bg2} hvBg={colors?.bg3}
                    onClick={() => navigateToDoc(targetDocs[0])}
                    onContextMenu={(e) => { e.preventDefault(); openRemoveMenu(e, 'target', targetDocs[0]); }} />
            )}
            {targetDocs.length > 1 && (
                <Icon value='right' flip={true} label={String(targetDocs.length)} style={{ padding: '4px 8px' }}
                    bg={colors?.bg2} hvBg={colors?.bg3}
                    labelMarginLeft={0}
                    onClick={(e) => openMultiMenu(e, 'target', targetDocs)} />
            )}
        </Row>

    </Row>
};