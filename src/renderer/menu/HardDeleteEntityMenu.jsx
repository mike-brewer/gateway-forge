import { useCallback } from "react";
import { Icon, Row } from "../common/dom";
import { useEntitiesStore } from "../stores/useEntitiesStore";







export const HardDeleteEntityMenu = ({ menu, colors, onClose }) => {
    const hardDelete = useEntitiesStore.getState().hardDelete;
    const getEntityById = useEntitiesStore.getState().byId;

    // menu.entityId (single) or
    // menu.deleteAll (true/false)

    // hard delete all relations associated with entity/entities


    const onConfirm = useCallback(() => {
        if (menu.deleteAll) {
            const allIds = useEntitiesStore.getState().allIds;
            const deletedIds = allIds.filter(id => {
                const ent = getEntityById[id];
                return ent?.deleted_at;
            });
            hardDelete(deletedIds);
        } else if (menu.entity) {
            hardDelete([menu.entity?.id]);
        };
        onClose();
    }, [menu, hardDelete, onClose]);


    return <>
        <Row style={{padding: 5, background: colors?.bg2, alignItems: 'center', gap: 10}}>
            <Icon value='warning' size='1.2em' color={colors?.red} selected={true} fillOnHover={true} hvColor={colors?.red}/>
            <div style={{fontSize: '1.1em', marginRight: 10}}>This cannot be undone</div>
        </Row>
        <Row style={{gap: 2, marginTop: 2}}>
            <Icon value='close' size='1em' label='Cancel' bg={colors?.bg1} hvBg={colors?.bg2} style={{padding: 5, flexGrow: 1}}
                onClick={onClose} />
            <Icon value='delete' size='1em' label={'Confirm'} bg={colors?.bg1} hvBg={colors?.bg2} style={{padding: 5, flexGrow: 1}} color={colors?.red}
                 onClick={onConfirm} />
        </Row>
    </>


};
