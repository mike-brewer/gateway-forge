import { memo, useCallback, useMemo } from "react";
import { SectionWrapper } from "./SectionWrapper";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useAudioPlayer } from "../../utils/audio/AudioPlayerContext";
import { useAudio } from "../../utils/hooks/useAudio";
import { ID } from "../../utils/helpers";
import { useMenuStore } from "../../stores/useMenuStore";
import { Input } from "../../common/input";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useSelectEntity } from "../../utils/hooks/useSelection";


const EMPTY_ARRAY = Object.freeze([]);


export const InventorySection = memo(function InventorySection({ section, colors, deleteSection, updateSection, onReorder}) {
    const addInventoryItem = useSelectEntity(EMPTY_ARRAY, (ent) => {
        if (!ent) return;

        const newItems = {
            ...(section?.items || {}),
            [ent?.id]: 1
        };
        updateSection(section?.id, { items: newItems });
    })



    const updateItem = useCallback((itemId, newValue) => {
        const newItems = {
            ...(section?.items || {}),
            [itemId]: newValue
        }
        updateSection(section?.id, { items: newItems });
    }, [updateSection, section]);


    const deleteItem = useCallback((itemId) => {
        const newItems = { ...(section?.items || {}) };
        delete newItems[itemId];
        updateSection(section?.id, { items: newItems });
    }, [updateSection, section]);


    const openOptions = useCallback((e, item) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Remove Item', icon: 'delete', action: () => {
                        deleteItem(item?.id);
                        closeMenu('custom-menu');
                    }, color: colors?.red }
                ]}
            ]
        });
    }, [deleteItem, colors]);




    return <SectionWrapper section={section} colors={colors} deleteSection={deleteSection} updateSection={updateSection} onReorder={onReorder}
        options={<>
            <Icon value='add' onClick={addInventoryItem} size='1.1em' />
        </>}>
        <Column style={{margin: 10, padding: 0, borderRadius: 5, overflow: 'hidden', fontSize: '0.9em', gap: 2}}>
            {Object.keys(section?.items || {})
                .map((itemId, i) => 
                    <InventoryItem
                        key={`inventory-item-${itemId}-${i}`}
                        entityId={itemId}
                        value={section?.items?.[itemId]}
                        colors={colors}
                        updateItem={updateItem}
                        deleteItem={deleteItem}
                        openOptions={openOptions}
                    />
                )}
        </Column>
    </SectionWrapper>
});




const InventoryItem = ({ entityId, value, colors, updateItem, deleteItem, openOptions }) => {
    const entity = useEntitiesStore((s) => s.byId?.[entityId]);


    return <Row style={{ overflow: 'hidden', background: colors?.bg2, alignItems: 'center' }}>
        <div style={{width: 5, height: '100%', background: colors?.bg3, flexShrink: 0}} />
        <Row style={{alignItems: 'center', flexGrow: 1, padding: '2px 4px'}}>
            <Icon value={entity?.subtype} value2={entity?.type} size='1.1em' fillOnHover={true} hvColor={colors?.text} selected={true} />
            <div style={{marginLeft: 5, color: colors?.text}}>{entity?.name}</div>
            <GSpacer />
            <Input type='number' value={value} onBlur={(newValue) => updateItem(entityId, newValue)} colors={colors}
                style={{width: 60, textAlign: 'center', border: 'none', background: 'inherit'}}  />
            <Icon value='options' size='1.1em' onClick={(e) => openOptions(e, { id: entityId })} />
        </Row>
    </Row>
}



