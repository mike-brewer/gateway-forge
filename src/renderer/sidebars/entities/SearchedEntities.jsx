import { useMemo, useState } from "react";
import { Column } from "../../common/dom"
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { EntityRow } from "../../common/entity";
import { useStateStore, useUIState } from "../../stores/useStateStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { useEntityClick, useEntityContextMenu, useEntityDragAndDropHandlers } from "./hooks";






const EMPTY_OBJECT = Object.freeze({});


export const SearchedEntities = ({ colors, searchString }) => {
    const allEntityIds = useEntitiesStore((s) => s.allIds);
    const entityById = useEntitiesStore((s) => s.byId);
    const updateEntity = useEntitiesStore((s) => s.update);
    const [droppingOntoId, setDroppingOntoId] = useState(null);
    const createRelation = useRelationsStore((s) => s.create);
    const containedBy = useRelationsStore((s) => s.byTypeByTarget?.contains ?? EMPTY_OBJECT);
    const deleteRelation = useRelationsStore((s) => s.delete);
    const openMenu = useMenuStore.getState().openRoot;
    const ui = useUIState();
    const updateUI = useStateStore((s) => s.updateUI);
    const getLocalRels = useRelationsStore((s) => s.getForEntityLocal);

    const containsBySource = useRelationsStore((s) => s.byTypeBySource?.contains ?? EMPTY_OBJECT);
    const relationById = useRelationsStore((s) => s.byId);


    const onClick = useEntityClick(
        ui, 
        updateUI
    );

    const onContextMenu = useEntityContextMenu(
        openMenu, 
        getLocalRels, 
        createRelation, 
        containsBySource, 
        relationById
    );
    
    const { handleDragStart, handleDragOver, handleDrop } = useEntityDragAndDropHandlers(
        createRelation, 
        deleteRelation, 
        containedBy, 
        containsBySource, 
        relationById, 
        setDroppingOntoId
    );
    
    const searchLower = searchString.trim().toLowerCase();

    const collection = useMemo(() => {
        return allEntityIds
            .map((id) => entityById[id])
            .filter(Boolean)
            .filter((ent) => !ent.deleted_at)
            .filter((ent) => (ent.name ?? "").toLowerCase().includes(searchLower))
            .sort((a, b) => a.name.localeCompare(b.name))
            .filter((_, i) => i < 10)
    }, [allEntityIds, entityById, searchLower]);


    const containerStyle = useMemo(() => ({gap: 2, marginBottom: 0, borderBottom: `1px solid ${colors?.bg}`, padding: '5px 10px 10px 10px', marginTop: 10}), [colors?.bg]);


    return <Column style={containerStyle}>
        {collection.map((entity) => (
            <EntityRow
                key={"entity-row-" + entity.id}
                entity={entity}
                colors={colors}
                onClick={onClick}
                onContextMenu={onContextMenu}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                setDroppingOntoId={setDroppingOntoId}
                droppingOntoId={droppingOntoId}
                updateEntity={updateEntity}
                entityById={entityById}
                searchString={searchString}
                nestedId={`${entity.id}`}
            />
        ))}

        {!collection.length && searchString.trim() && <div style={{ color: colors?.text_dark, fontStyle: 'italic', padding: '5px', margin: 'auto' }}>No entities found</div>}
    </Column>
};