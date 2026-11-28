import React, { memo, useCallback, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Column, GSpacer, Icon, Row } from '../../common/dom'
import { useRelationsStore } from '../../stores/useRelationsStore'
import { EntityRow } from '../../common/entity';
import { useMenuStore } from '../../stores/useMenuStore';
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { useEntitiesStore } from '../../stores/useEntitiesStore';
import { useDocumentsStore } from '../../stores/useDocumentsStore';
import { capitalize, isDescendant } from '../../utils/helpers';
import { useGetEntityColor } from '../../utils/hooks/useColorManagement';





const EMPTY_OBJECT = Object.freeze({});
const containerStyle = {gap: 4, padding: '0px 10px 10px 10px', marginTop: 10, overflowY: 'auto', scrollbarWidth: 'thin'};

function highlightMatch(text, query, colors) {
    const label = String(text ?? "");
    const q = String(query ?? "").trim().toLowerCase();
    if (!q) return label;
    const lower = label.toLowerCase();
    const idx = lower.indexOf(q);
    if (idx === -1) return label;
    const before = label.slice(0, idx);
    const match  = label.slice(idx, idx + q.length);
    const after  = label.slice(idx + q.length);
    return <>{before}<span style={{ background: colors?.bg3 ?? '#3b82f6', color: colors?.text ?? '#fff', borderRadius: 4, padding: '0 3px' }}>{match}</span>{after}</>;
}


function RelationsCollection({ colors, showDeleted = false, searchString, sortBy, filterTags }) {
    const allIds = useRelationsStore((s) => s.allIds);
    const entityById = useEntitiesStore((s) => s.byId);
    const docById = useDocumentsStore((s) => s.byId);
    const byId = useRelationsStore((s) => s.byId);
    const byTypeBySource = useRelationsStore((s) => s.byTypeBySource ?? EMPTY_OBJECT);
    const openMenu = useMenuStore.getState().openRoot;
    const ui = useUIState();
    const updateUI = useStateStore((s) => s.updateUI);




    // Track IDs present at initial mount so newly-added items animate in immediately.
    const initialIdsRef = useRef(null);

    const onClick = useCallback((e, ent) => {
        let openedRelations = [...(ui?.openedRelations || [])];
        if (openedRelations.includes(ent.id)) {
            openedRelations = openedRelations.filter((id) => id !== ent.id);
        } else {
            openedRelations.push(ent.id);
        }
        updateUI({ openedRelations });
    }, [ui?.openedRelations, updateUI]);


    const onContextMenu = useCallback((e, rel) => {
        e.preventDefault();
        if (rel?.deleted_at) {
            openMenu('hard-delete-relation-menu', {
                type: 'hard-delete-relation-menu',
                position: {
                    x: e.clientX,
                    y: e.clientY,
                },
                anchorRect: e.target.getBoundingClientRect(),
                relation: rel,
            });
        } else {
            openMenu('relation-menu', {
                type: 'relation-menu',
                position: {
                    x: e.clientX,
                    y: e.clientY,
                },
                anchorRect: e.target.getBoundingClientRect(),
                relation: rel,
            });
        }
        
    }, [openMenu]);
    


    const collection = useMemo(() => {
        const lc = searchString?.toLowerCase() ?? '';
        const hasTagFilter = filterTags && filterTags.length > 0;

        const arr = Object.keys(byTypeBySource?.[ui?.sidebarRelationType || 'contains'] || {})
            .map(id => {
                const ent = entityById[id];
                const d = docById[id];
                if (ent) return { ...ent, _isDoc: false };
                if (d) return { id: d.id, name: d.title || 'Untitled', type: 'document', subtype: null, data: d.data, created_at: d.created_at, deleted_at: d.deleted_at, _isDoc: true };
                return null;
            })
            .filter(item => !item?.deleted_at)
            .filter(Boolean)
            .map(ent => {
                // Does the source entity itself match? If so, show all its relations.
                // If not, only show relations whose target name matches.
                const sourceMatches = !lc || ent?.name?.toLowerCase().includes(lc);
                const relations = byTypeBySource?.[ui?.sidebarRelationType ?? 'contains']?.[ent?.id]
                    ?.map(relId => {
                        let rel = byId[relId];
                        const targetEnt = entityById[rel?.target];
                        const targetDoc = docById[rel?.target];
                        const resolvedTarget = targetEnt || (targetDoc ? { id: targetDoc.id, name: targetDoc.title || 'Untitled', type: 'document', subtype: null, data: targetDoc.data, _isDoc: true } : null);
                        return {
                            ...rel,
                            targetEnt: resolvedTarget
                        }
                    })
                    .filter(rel => showDeleted ? rel?.deleted_at : !rel?.deleted_at)
                    .filter(rel => {
                        if (!hasTagFilter) return true;
                        const relTags = rel?.data?.tags || [];
                        return filterTags.every(t => relTags.includes(t));
                    })
                    .filter(rel => !lc || sourceMatches || rel?.targetEnt?.name?.toLowerCase().includes(lc))
                    ?.sort((a, b) => (a.targetEnt?.name || '').localeCompare(b.targetEnt?.name || ''))
                    || [];
                return { entity: ent, relations };
            })
            .filter(item => item?.relations?.length > 0);

        // Apply sorting
        if (sortBy) {
            if (sortBy === 'name_asc') {
                arr.sort((a, b) => (a.entity.name || "").localeCompare(b.entity.name || "", undefined, { sensitivity: "base" }));
            } else if (sortBy === 'name_desc') {
                arr.sort((a, b) => (b.entity.name || "").localeCompare(a.entity.name || "", undefined, { sensitivity: "base" }));
            } else if (sortBy === 'date_newest') {
                arr.sort((a, b) => new Date(b.entity.created_at) - new Date(a.entity.created_at));
            } else if (sortBy === 'date_oldest') {
                arr.sort((a, b) => new Date(a.entity.created_at) - new Date(b.entity.created_at));
            } else if (sortBy === 'type_asc') {
                arr.sort((a, b) => (a.entity.type || "").localeCompare(b.entity.type || "", undefined, { sensitivity: "base" }));
            } else if (sortBy === 'type_desc') {
                arr.sort((a, b) => (b.entity.type || "").localeCompare(a.entity.type || "", undefined, { sensitivity: "base" }));
            } else if (sortBy === 'contained_most') {
                arr.sort((a, b) => (b.relations?.length || 0) - (a.relations?.length || 0));
            } else if (sortBy === 'contained_least') {
                arr.sort((a, b) => (a.relations?.length || 0) - (b.relations?.length || 0));
            }
        } else {
            arr.sort((a, b) => (a.entity.name || "").localeCompare(b.entity.name || "", undefined, { sensitivity: "base" }));
        }

        return arr;
    }, [allIds, byId, showDeleted, entityById, byTypeBySource, ui?.sidebarRelationType, searchString, sortBy, filterTags, docById]);

    if (initialIdsRef.current === null) {
        initialIdsRef.current = new Set(collection.map((item) => item.entity.id));
    }

    const animIndex = useCallback((id, index) => {
        return initialIdsRef.current.has(id) ? index : 0;
    }, []);




    return <Column style={containerStyle}>
        {collection?.map((item, i) => <RelationItem
            key={'relation-item-' + item.entity.id}
            index={animIndex(item.entity.id, i)}
            item={item}
            colors={colors}
            onClick={onClick}
            onContextMenu={onContextMenu}
            searchString={searchString}
            hasTagFilter={filterTags && filterTags.length > 0}
        />)}

    
    </Column>
};




const RelationItem = memo(function RelationItem({ index, item, colors, onClick, onContextMenu, searchString, hasTagFilter }) {
    const [hover, setHover] = useState(false);
    const ui = useUIState();
    const getEntityColor = useGetEntityColor(colors);
    
    const isOpened = useMemo(() => {
        return ui?.openedRelations?.includes(item?.entity?.id);
    }, [ui?.openedRelations, item?.entity?.id]);



    const style = useMemo(() => ({
        alignItems: 'center', gap: 5,
        cursor: 'pointer',
        height: 22, borderRadius: 3,
        overflow: 'hidden',
        background: hover ? colors?.bg2 : 'inherit',
        color: hover ? colors?.text : colors?.text_dark,
        transition: 'background 0.2s, color 0.2s',
    }), [hover, isOpened, colors]);


    return <motion.div style={{ display: 'flex', flexDirection: 'column' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.1, delay: index * 0.05 }}>
        <Row style={style} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onClick={(e) => onClick(e, item.entity)}>
            <div style={{width: 5, background: isOpened ? colors?.bg3 : colors?.bg2, height: '100%'}} />
            <Icon value={item?.entity?.subtype} value2={item?.entity?.type} size='1.1em' selected={isOpened} fillOnHover={true} color={getEntityColor(item?.entity)} hvColor={getEntityColor(item?.entity)} />
            <div style={{color: (isOpened || hover) ? colors?.text : colors?.text_dark, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap'}}>{highlightMatch(item?.entity?.name, searchString, colors)}</div>
            <GSpacer />
            {item?.relations?.length > 0 && <div style={{color: (isOpened || hover) ? colors?.text : colors?.text_dark, margin: '0px 5px'}}>{item?.relations?.length}</div>}
            {/*<Icon value='source' size='1.1em' style={{marginRight: 5}} selected={isOpened} fillOnHover={true} />*/}
        </Row>


        {(searchString || hasTagFilter || isOpened) && item?.relations?.length > 0 && <Column style={{marginLeft: 16, marginTop: 2, gap: 2}}>
            {item?.relations?.map((rel, j) => <EntItem
                key={'relation-target-' + rel.id}
                index={j}
                relation={rel}
                colors={colors}
                onClick={onClick}
                onContextMenu={onContextMenu}
                searchString={searchString}
                getEntityColor={getEntityColor}
            />)}
        </Column>}
    </motion.div>
});



const EntItem = memo(function EntItem({ index, relation, colors, onClick, getEntityColor, onContextMenu, searchString }) {
    const [hover, setHover] = useState(false);
    const containsBySource = useRelationsStore((s) => s.byTypeBySource?.contains ?? EMPTY_OBJECT);
    const relationById = useRelationsStore((s) => s.byId);

    const style = useMemo(() => ({
        alignItems: 'center', gap: 5,
        cursor: 'pointer',
        height: 22, borderRadius: 4,
        overflow: 'hidden',
        background: hover ? colors?.bg2 : 'inherit',
        color: hover ? colors?.text : colors?.text_dark,
        transition: 'background 0.2s, color 0.2s',
        flexGrow: 1,
        paddingLeft: 3
    }), [hover, colors]);


    const cannotRestore = useMemo(() => {
        return isDescendant(relation?.target, relation?.source, containsBySource, relationById);
    }, [relation?.target, relation?.source, containsBySource, relationById]);

    const onRestore = useCallback((e) => {
        e.stopPropagation();
        if (cannotRestore) {
            return;
        };
        const update = useRelationsStore.getState().update;
        update(relation.id, { deleted_at: null });
    }, [relation.id, cannotRestore]);


    return <motion.div style={{ display: 'flex', flexDirection: 'row' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.1, delay: index * 0.05 }}>
        {relation?.bidirectional < 1 && <Icon value='down_right' className='flip-horiz' size='1.1em' style={{marginRight: 0}} />}
        {relation?.bidirectional > 0 && <Icon value='bidirectional' selected={true} hvColor={colors?.yellow} size='1.1em' />}

        <Row style={style} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onContextMenu={(e) => onContextMenu(e, relation)}>
            <Icon value={relation?.targetEnt?.subtype} value2={relation?.targetEnt?.type} size='1.1em' color={getEntityColor?.(relation?.targetEnt)} hvColor={getEntityColor?.(relation?.targetEnt)} />
            <div style={{overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis'}}>{highlightMatch(relation?.targetEnt?.name, searchString, colors)}</div>
            <GSpacer />
            
            {!cannotRestore && relation?.deleted_at && <Icon value='restore' size='1.1em' hvColor={colors?.green} style={{marginRight: 2}} 
                onClick={onRestore} />}
            {cannotRestore && relation?.deleted_at && <Icon value='warning' size='1em' color={colors?.red} style={{marginRight: 2}}
                title="Cannot restore relation as it would create a circular reference" />}
        </Row>
    </motion.div>
});





export default RelationsCollection