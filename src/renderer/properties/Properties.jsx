import React, { useCallback, useMemo } from 'react'
import { useStateStore, useUIState } from '../stores/useStateStore'
import { Column, Icon, Row } from '../common/dom';
import OpenedProperties from './OpenedProperties';
import { useEntitiesStore } from '../stores/useEntitiesStore';
import { useRelationsStore } from '../stores/useRelationsStore';
import { useDocumentsStore } from '../stores/useDocumentsStore';
import { useGetEntityColor, useGetRelationColor } from '../utils/hooks/useColorManagement';
import { useSelectEntity } from '../utils/hooks/useSelection';
import { StaggerColumn, StaggerColumnItem } from '../common/animate';


const STATIC_ARRAY = Object.freeze([]);

function Properties({ colors }) {

    const openedId = useStateStore((s) => s.state?.openedId);
    if (!openedId) return <Row style={{overflow: 'hidden'}}>
        <div style={{width: 2, height: '100%', background: colors?.bg}} />
        <div style={{width: 2, height: '100%', background: colors?.bg3}} />
        <div style={{width: 2, height: '100%', background: colors?.bg}} />
        <NotOpened colors={colors} />
    </Row>;

    
    return <Row style={{overflow: 'hidden'}}>
        <div style={{width: 2, height: '100%', background: colors?.bg}} />
        <div style={{width: 2, height: '100%', background: colors?.bg3}} />
        <div style={{width: 2, height: '100%', background: colors?.bg}} />
        <OpenedProperties openedId={openedId} colors={colors} />
    </Row>;
};





const NotOpened = ({ colors }) => {

    const pinnedIds = useStateStore((s) => s.state?.pinnedIds || STATIC_ARRAY);

    const selectEntity = useSelectEntity(STATIC_ARRAY, (ent) => {
        const updateState = useStateStore.getState().update;
        updateState({ openedId: ent?.id });
    });

    return <Column style={{background: colors?.bg1}}>
        <StaggerColumnItem index={0} delay={0} initial={{ opacity: 0, y: 0 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Icon value='info' hvBg={colors?.bg3} bg={colors?.bg2} style={{padding: '5px 7px', height: 25}} iconSize='1.4em' fillOnHover={true} 
            onClick={selectEntity} />
        </StaggerColumnItem>
        <div style={{borderTop: `2px solid ${colors?.bg}`, width: '100%'}} />

        {pinnedIds.map((id, index) => 
            <StaggerColumnItem key={'pin-'+index} index={index} delay={0.2 + index*0.1} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}>
                <Pin id={id} colors={colors} />
            </StaggerColumnItem>
        )}
    </Column>
};



const Pin = ({ id, colors }) => {
    const entity = useEntitiesStore((s) => s.byId[id]);
    const relation = useRelationsStore((s) => s.byId[id]);
    const doc = useDocumentsStore((s) => s.byId[id]);
    const getEntityColor = useGetEntityColor(colors);
    const getRelationColor = useGetRelationColor(colors);

    const item = entity || relation || doc;
    const type = entity ? 'entity' : relation ? 'relation' : doc ? 'document' : null;

    const color = (type === 'entity')
        ? getEntityColor(entity)
        : (type === 'relation')
            ? getRelationColor(relation)
            : (doc?.data?.color || colors?.text_dark);


    const selectPin = useCallback(() => {
        const updateState = useStateStore.getState().update;
        updateState({ openedId: id });
    }, [id]);

    const onDragStart = useCallback((e) => {
        const prefix = type === 'document' ? 'document' : 'entity';
        e.dataTransfer.setData("text/plain", `${prefix}:${id}`);
        e.dataTransfer.effectAllowed = "copyMove";
    }, [id, type]);


    const title = useMemo(() => {
        if (type === 'entity') {
            return `Entity: ${item?.name}`;
        } else if (type === 'relation') {
            let source = useEntitiesStore.getState().byId[item?.source] || useDocumentsStore.getState().byId[item?.source];
            let target = useEntitiesStore.getState().byId[item?.target] || useDocumentsStore.getState().byId[item?.target];
            const sourceName = source?.name || source?.title || 'Unknown';
            const targetName = target?.name || target?.title || 'Unknown';
            return `Relation: ${item?.type}\n${sourceName} → ${targetName}`;
        } else if (type === 'document') {
            return `Document: ${item?.title || 'Untitled'}`;
        }
        return ''; 
    }, [type, item]);


    if (!item) return null;

    return <Icon value={type === 'document' ? 'document' : item?.subtype} value2={type === 'document' ? null : item?.type} size='1.3em' hvBg={colors?.bg3} style={{padding: '5px 7px'}} 
        onClick={selectPin} fillOnHover={true} color={color} title={title}
        draggable={true} data-entity-id={id} onDragStart={onDragStart} />

};




export default Properties