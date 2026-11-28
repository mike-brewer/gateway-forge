import { useCallback, useMemo, useState } from "react";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { MenuOption, MenuSection } from "./MenuComponents";
import { Icon, Row } from "../common/dom";
import { useMenuStore } from "../stores/useMenuStore";
import { useRelationsStore } from "../stores/useRelationsStore";
import { useNotificationStore } from "../stores/useNotificationStore";
import { collectContainedEntityIds, collectRelationIdsForEntities } from "../utils/helpers";
import { useStateStore } from "../stores/useStateStore";



export const RelationMenu = ({ menu, onClose, colors }) => {
    const openMenu = useMenuStore.getState().openRoot;
    const notify = useNotificationStore((s) => s.notify);



    const openDeleteMenu = useCallback((e) => {
        e.stopPropagation();
        onClose();

        openMenu('delete-relation-menu', {
            type: 'delete-relation-menu',
            position: {
                x: menu.position.x,
                y: menu.position.y,
            },
            anchorRect: menu.anchorRect,
            relation: menu.relation,
        });
    }, [menu.relation, openMenu]);


    const openInfo = useCallback((e) => {
        e.stopPropagation();
        onClose();

        const updateState = useStateStore.getState().update;
        updateState({
            openedId: menu.relation.id,
        })
    }, [menu.relation.id, onClose]);


    const toggleBidirectional = useCallback(() => {
        const updateRelation = useRelationsStore.getState().update;
        const rel = menu?.relation;
        if (!rel) return;

        try {
            updateRelation(rel.id, { bidirectional: !rel.bidirectional });
            notify({ 
                type: 'info', 
                message: `Relation is now ${!rel.bidirectional ? 'bidirectional' : 'unidirectional'}` 
            });
            onClose();
        } catch (error) {
            notify({ type: 'error', message: 'Failed to update relation' });
        }
    }, [menu.relation, onClose, notify]);


    return <>
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Bi-Directional' icon={'box'} selected={menu?.relation?.bidirectional} colors={colors} action={toggleBidirectional} 
                ignoreSelectedBg={true} />
        </MenuSection>

        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Properties' icon='info' colors={colors} action={openInfo} />
        </MenuSection>

        <MenuSection colors={colors}>
            <MenuOption label='Delete Relation' icon='delete' colors={colors} color={colors?.red} 
                action={openDeleteMenu} />
        </MenuSection>
    </>
};





export const DeleteRelationMenu = ({ menu, onClose, colors }) => {
    const deleteRelation = useRelationsStore((s) => s.delete);
    const notify = useNotificationStore((s) => s.notify);

    const onDelete = useCallback(async () => {
        const rootId = menu?.relation?.id;
        if (!rootId) return;

        try {
            let toDelete = [rootId];
            await deleteRelation(toDelete);
            notify({ type: 'success', message: 'Deleted relation' });
            onClose();
        } catch (error) {
            notify({ type: 'error', message: 'Failed to delete relation' });
        }
    }, [menu?.relation?.id, onClose, deleteRelation, notify]);



    return <>
        <Row style={{padding: 5, alignItems: 'center', gap: 10, background: colors?.bg2}}>
            <Icon value='delete' color={colors?.red} size='1.2em' />
            <div style={{marginRight: 5, whiteSpace: 'nowrap'}}>Really delete relation?</div>
        </Row>

        <Row style={{gap: 2}}>
            <Icon value='close' size='1em' label='Cancel' bg={colors?.bg1} hvBg={colors?.bg2} style={{padding: 5, flexGrow: 1}}
                onClick={onClose}/>
            <Icon value='delete' size='1em' label={'Delete'} bg={colors?.bg1} hvBg={colors?.bg2} style={{padding: 5, flexGrow: 1}} color={colors?.red}
                onClick={onDelete} />
        </Row>
        
    </>
};