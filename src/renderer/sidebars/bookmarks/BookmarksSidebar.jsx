import React, { useCallback, useMemo, useRef } from 'react'
import { Column } from '../../common/dom'
import { useStateStore, useUIState } from '../../stores/useStateStore'
import { useEntitiesStore } from '../../stores/useEntitiesStore';
import { EntityRow } from '../../common/entity';
import { useMenuStore } from '../../stores/useMenuStore';
import { useRelationsStore } from '../../stores/useRelationsStore';
import { useGetEntityColor } from '../../utils/hooks/useColorManagement';
import { useEntityDragAndDropHandlers } from '../entities/hooks';

const EMPTY_OBJECT = Object.freeze({});

function BookmarksSidebar({ colors }) {
  const state = useStateStore((s) => s.state);
  const entityById = useEntitiesStore((s) => s.byId);
  const ui = useUIState();
  const updateUI = useStateStore((s) => s.updateUI);
  const updateEntity = useEntitiesStore((s) => s.update);
  const openMenu = useMenuStore.getState().openRoot;
  const getLocalRels = useRelationsStore((s) => s.getForEntityLocal);
  const getEntityColor = useGetEntityColor(colors);

  // Drag-and-drop support
  const [droppingOntoId, setDroppingOntoId] = React.useState(null);
  const createRelation = useRelationsStore((s) => s.create);
  const deleteRelation = useRelationsStore((s) => s.delete);
  const containedBy = useRelationsStore((s) => s.byTypeByTarget?.contains ?? EMPTY_OBJECT);
  const containsBySource = useRelationsStore((s) => s.byTypeBySource?.contains ?? EMPTY_OBJECT);
  const relationById = useRelationsStore((s) => s.byId);

  const { handleDragStart, handleDragOver, handleDrop } = useEntityDragAndDropHandlers(
    createRelation,
    deleteRelation,
    containedBy,
    containsBySource,
    relationById,
    setDroppingOntoId
  );

  // Track IDs present at initial mount so newly-added items animate in immediately.
  const initialIdsRef = useRef(null);

  const collection = useMemo(() => {
    return (state?.bookmarked || [])
      .map(id => entityById[id])
      .filter(Boolean)
      .sort((a, b) => a?.name?.localeCompare(b?.name));
  }, [state?.bookmarked, entityById]);

  if (initialIdsRef.current === null) {
    initialIdsRef.current = new Set(collection.map((e) => e.id));
  }

  const animIndex = useCallback((entity, index) => {
    return initialIdsRef.current.has(entity.id) ? index : 0;
  }, []);


  const onClick = useCallback((e, ent, nestedId) => {
    const key = nestedId ?? ent.id;
    let openedEntities = [...(ui?.openedEntities || [])];
    if (openedEntities.includes(key)) {
      openedEntities = openedEntities.filter((id) => id !== key);
    } else {
      openedEntities.push(key);
    }
    updateUI({ openedEntities });
  }, [ui?.openedEntities, updateUI]);


  const onContextMenu = useCallback((e, ent, parent) => {
    e.preventDefault();
    if (ent?.deleted_at) {
      openMenu('hard-delete-entity-menu', {
          type: 'hard-delete-entity-menu',
          position: {
              x: e.clientX,
              y: e.clientY,
          },
          anchorRect: e.target.getBoundingClientRect(),
          entity: ent,
      });
    } else {
      let containsRel = getLocalRels(ent.id)?.find(rel => rel.type === "contains" && rel.source === parent?.id && rel?.target === ent?.id);
      openMenu('entity-menu', {
          type: 'entity-menu',
          position: {
              x: e.clientX,
              y: e.clientY,
          },
          anchorRect: e.target.getBoundingClientRect(),
          entity: ent,
          containsRel: containsRel,
      });
    }
      
  }, [openMenu]);


  return <Column style={{gap: 2, padding: '0px 10px 10px 10px', marginTop: 10, overflowY: 'auto', scrollbarWidth: 'thin'}}>
      {collection.map((entity, i) => (
        <EntityRow
          key={"bookmark-row-" + entity?.id}
          index={animIndex(entity, i)}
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
          getEntityColor={getEntityColor}
          nestedId={`${entity.id}`}
        />
      ))}
      
  </Column>
}

export default BookmarksSidebar