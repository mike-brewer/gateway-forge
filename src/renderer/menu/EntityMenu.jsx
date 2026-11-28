import { useCallback, useMemo, useState } from "react";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { MenuOption, MenuSection } from "./MenuComponents";
import { Icon, Row } from "../common/dom";
import { useMenuStore } from "../stores/useMenuStore";
import { useRelationsStore } from "../stores/useRelationsStore";
import { collectContainedEntityIds, collectRelationIdsForEntities } from "../utils/helpers";
import { useStateStore } from "../stores/useStateStore";
import { useDocumentsStore } from "../stores/useDocumentsStore";
import { useNotificationStore } from "../stores/useNotificationStore";



export const EntityMenu = ({ menu, onClose, colors }) => {
    const openMenu = useMenuStore.getState().openRoot;
    const state = useStateStore((s) => s.state);
    const updateState = useStateStore((s) => s.update);
    const notify = useNotificationStore((s) => s.notify);
    const createRelation = useRelationsStore((s) => s.create);

    // Multi-select: use IDs passed from context menu (captured at right-click time)
    const multiSelectedIds = useMemo(() => {
        const passed = menu?.selectedEntityIds || [];
        // Only treat as multi-select when 2+ selected AND the right-clicked entity is among them
        if (passed.length >= 2 && passed.includes(menu?.entity?.id)) return passed;
        return [];
    }, [menu?.selectedEntityIds, menu?.entity?.id]);

    const createFolderWithSelected = useCallback(async () => {
        onClose();
        const createEntity = useEntitiesStore.getState().create;
        const folder = await createEntity({ name: 'New Folder', type: 'folder' });
        if (!folder) return;
        for (const entId of multiSelectedIds) {
            await createRelation({ type: 'contains', source: folder.id, target: entId, bidirectional: 0 });
        }
        useStateStore.getState().update({ selectedEntityIds: [] });
        notify({ type: 'success', message: `Created folder containing ${multiSelectedIds.length} entities.` });
    }, [multiSelectedIds, createRelation, onClose, notify]);


    const isBookmarked = useMemo(() => {
        return state?.bookmarked?.includes(menu.entity.id);
    }, [state?.bookmarked, menu.entity.id]);

    const openDeleteMenu = useCallback((e) => {
        e.stopPropagation();
        onClose();

        openMenu('delete-entity-menu', {
            type: 'delete-entity-menu',
            position: {
                x: menu.position.x,
                y: menu.position.y,
            },
            anchorRect: menu.anchorRect,
            entity: menu.entity,
        });
    }, [menu.entity, openMenu]);

    const openDeleteContainsMenu = useCallback((e) => {
        e.stopPropagation();
        onClose();

        openMenu('delete-relation-menu', {
            type: 'delete-relation-menu',
            position: {
                x: menu.position.x,
                y: menu.position.y,
            },
            anchorRect: menu.anchorRect,
            relation: menu.containsRel
        });
    }, [menu.containsRel, openMenu]);


    const toggleBookmark = useCallback(() => {
        let newBookmarks = [...(state?.bookmarked || [])];
        if (isBookmarked) {
            newBookmarks = newBookmarks.filter(id => id !== menu.entity.id);
            notify({ type: 'info', message: `Removed "${menu.entity.name}" from bookmarks` });
        } else {
            newBookmarks.push(menu.entity.id);
            notify({ type: 'info', message: `Added "${menu.entity.name}" to bookmarks` });
        }
        updateState({ bookmarked: newBookmarks });
    }, [isBookmarked, menu.entity.id, menu.entity.name, state?.bookmarked, updateState, notify]);

    


    const openCreationMenu = useCallback((e) => {
        e.stopPropagation();
        onClose();

        openMenu('entity-create', {
            type: 'entity-create',
            position: {
                x: menu.position.x,
                y: menu.position.y,
            },
            anchorRect: menu.anchorRect,
            noCalendar: true,
            onCreateEntity: menu?.onCreateEntity,
            doNotClose: true
        });
    }, [menu.entity, openMenu, onClose, menu?.onCreateEntity]);


    const openSelectionMenu = useCallback((e) => {
        e.stopPropagation();
        onClose();

        openMenu('select-entity-menu', {
            type: 'select-entity-menu',
            position: {
                x: menu.position.x,
                y: menu.position.y,
            },
            anchorRect: menu.anchorRect,
            onSelectEntity: menu?.onSelectEntity,
            entityIds: menu?.entityIds,
        });
    }, [menu.entity, openMenu, onClose, menu?.onSelectEntity, menu?.entityIds]);



    const openInfo = useCallback((e) => {
        e.stopPropagation();
        onClose();

        const updateState = useStateStore.getState().update;
        updateState({
            openedId: menu.entity.id,
        })
    }, [menu.entity.id, onClose]);







    return <>
        {multiSelectedIds.length >= 2 && (
            <MenuSection bottomBorder={true} colors={colors}>
                <MenuOption
                    label={`New Folder with ${multiSelectedIds.length} Items`}
                    icon='folder'
                    colors={colors}
                    action={createFolderWithSelected}
                />
            </MenuSection>
        )}
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='New Entity' icon='right' colors={colors} action={openCreationMenu} />
            <MenuOption label='Add Contains' icon='search' colors={colors} action={openSelectionMenu} />
        </MenuSection>

        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Properties' icon='info' colors={colors} action={openInfo} />
            {!isBookmarked && <MenuOption label='Bookmark' icon='bookmark_add' colors={colors} action={toggleBookmark}/>}
            {isBookmarked && <MenuOption label='Un-Bookmark' icon='bookmark_remove' colors={colors} action={toggleBookmark} />}
        </MenuSection>

       {menu?.containsRel && <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Remove Contains' icon='remove' colors={colors} color={colors?.red} 
                action={openDeleteContainsMenu} />
        </MenuSection>}

        <MenuSection colors={colors}>
            
            <MenuOption label='Delete Entity' icon='delete' colors={colors} color={colors?.red} 
                action={openDeleteMenu} />
        </MenuSection>
    </>
};



const EMPTY_OBJECT = Object.freeze({});
const EMPTY_ARRAY = Object.freeze([]);

export const DeleteEnityMenu = ({ menu, onClose, colors }) => {
    const contains = useRelationsStore((s) => s.byTypeBySource?.contains ?? EMPTY_OBJECT);
    const relationById = useRelationsStore((s) => s.byId);
    const allRelationsOf = useRelationsStore((s) => s.getForEntityLocal);

    const [deleteContained, setDeleteContained] = useState(false);
    const [deleteDocuments, setDeleteDocuments] = useState(false);
    const selectedIds = useStateStore((s) => s.state?.selectedEntityIds || EMPTY_ARRAY);
    const docBySource = useDocumentsStore((s) => s.bySource);

    const notify = useNotificationStore((s) => s.notify);

    // ---- Determine root deletion set (multi-select if present, else menu entity) ----
    const rootIds = useMemo(() => {
        const sel = Array.isArray(selectedIds) ? selectedIds.filter(Boolean) : [];
        if (sel.length > 0) return sel;

        const single = menu?.entity?.id;
        return single ? [single] : [];
    }, [selectedIds, menu?.entity?.id]);

    // Used for label (name when single)
    const singleName = menu?.entity?.name;

    // ---- Collect ALL nested "contains" for ALL rootIds (deduped) ----
    const nestedContained = useMemo(() => {
        if (!rootIds.length) return [];

        const rootSet = new Set(rootIds);
        const visitedEntity = new Set(); // prevents cycles
        const outSet = new Set();

        // queue of entities to expand (start from roots)
        const queue = [...rootIds];

        while (queue.length) {
        const curEntityId = queue.shift();
        if (!curEntityId) continue;
        if (visitedEntity.has(curEntityId)) continue;
        visitedEntity.add(curEntityId);

        const relIds = contains[curEntityId] || EMPTY_ARRAY;
        for (const relId of relIds) {
            const rel = relationById[relId];
            if (!rel) continue;
            if (rel?.deleted_at) continue;

            const targetId = rel.target;
            if (!targetId) continue;

            // exclude anything already selected as a root
            if (!rootSet.has(targetId)) outSet.add(targetId);

            // keep walking down the tree
            queue.push(targetId);
        }
        }

        return Array.from(outSet);
    }, [rootIds, contains, relationById]);

    const headerText = useMemo(() => {
        if (rootIds.length === 0) return "Really delete?";
        if (rootIds.length === 1) return `Really delete ${singleName || "this entity"}?`;
        return `Really delete ${rootIds.length} entities?`;
    }, [rootIds, singleName]);

    const onDelete = useCallback(async () => {
        if (!rootIds.length) return;

        try {
            // Pull relation indexes ONCE (avoid reactive changes while deleting)
            const relState = useRelationsStore.getState();
            const containsBySource = relState.byTypeBySource?.contains || {};
            const relationByIdSnapshot = relState.byId || {};

            const relApi = useRelationsStore.getState();
            const deleteRelation = relApi.delete;

            const entApi = useEntitiesStore.getState();
            const deleteEntity = entApi.delete;

            // Build entity deletion set: roots (+ optional recursive)
            const entityIdsToDelete = new Set();

            for (const rootId of rootIds) {
                const setForRoot = collectContainedEntityIds({
                    rootId,
                    includeContained: !!deleteContained,
                    containsBySource,
                    relationById: relationByIdSnapshot,
                });
                // collectContainedEntityIds might return Set or Array; normalize
                if (setForRoot instanceof Set) {
                    for (const id of setForRoot) entityIdsToDelete.add(id);
                } else if (Array.isArray(setForRoot)) {
                    for (const id of setForRoot) entityIdsToDelete.add(id);
                }
            }

            // Collect relations for those entities (source OR target)
            const relationIdsToDelete = collectRelationIdsForEntities({
                entityIdsSet: entityIdsToDelete,
                allRelationsOf, // your existing function
            });

            // Delete relations first (batched)
            if (relationIdsToDelete.length > 0) {
                await deleteRelation(relationIdsToDelete);
            }

            // Delete documents for the affected entities if requested
            if (deleteDocuments) {
                const docState = useDocumentsStore.getState();
                const deleteDoc = docState.delete;
                const docIds = [];
                for (const entId of entityIdsToDelete) {
                    const ids = docState.bySource[entId] || [];
                    for (const did of ids) docIds.push(did);
                }
                if (docIds.length > 0) {
                    await deleteDoc(docIds);
                }
            }

            // Delete entities (batched)
            if (entityIdsToDelete.size > 0) {
                await deleteEntity([...entityIdsToDelete]);
                notify({ type: 'success', message: `Deleted ${entityIdsToDelete.size} entities${deleteDocuments ? ' and their documents' : ''}.` });
            }

            onClose();
            const updateState = useStateStore.getState().update;
            updateState({ selectedEntityIds: [] });
        } catch (err) {
            console.error("Delete failed:", err);
        }
    }, [rootIds, deleteContained, deleteDocuments, allRelationsOf, onClose]);





    return <>
        <Row style={{ padding: 5, alignItems: "center", gap: 10, background: colors?.bg2 }}>
            <Icon value="delete" color={colors?.red} size="1.2em" />
            <div style={{ marginRight: 5, whiteSpace: "nowrap" }}>{headerText}</div>
        </Row>

        <Row style={{ alignItems: "center", gap: 10, padding: 10, margin: "auto" }}>
            <div>Also delete {nestedContained.length} contained?</div>
            <Icon
                value="box"
                onClick={() => setDeleteContained((v) => !v)}
                selected={deleteContained}
                fillOnHover={true}
                size="1em"
            />
        </Row>

        <Row style={{ alignItems: "center", gap: 10, padding: '0 10px 10px 10px', margin: "auto" }}>
            <div>Also delete documents?</div>
            <Icon
                value="box"
                onClick={() => setDeleteDocuments((v) => !v)}
                selected={deleteDocuments}
                fillOnHover={true}
                size="1em"
            />
        </Row>

        <Row style={{ gap: 2 }}>
            <Icon
                value="close"
                size="1em"
                label="Cancel"
                bg={colors?.bg1}
                hvBg={colors?.bg2}
                style={{ padding: 5, flexGrow: 1 }}
                onClick={onClose}
            />
            <Icon
                value="delete"
                size="1em"
                label={"Delete"}
                bg={colors?.bg1}
                hvBg={colors?.bg2}
                style={{ padding: 5, flexGrow: 1 }}
                color={colors?.red}
                onClick={onDelete}
            />
        </Row>
    </>
};
