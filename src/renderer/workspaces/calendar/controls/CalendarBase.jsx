import { useCallback } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom"
import { useMenuStore } from "../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { capitalize } from "../../../utils/helpers";
import { Input } from "../../../common/input";




export const CalendarBase = ({ calendar, colors }) => {


    const selectCalendarType = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        e.stopPropagation();

        const onSelectType = (type) => {
            const updateEntity = useEntitiesStore.getState().update;
            let newEntityData = {
                ...(calendar?.data || {}),
                calendarType: type
            };
            updateEntity(calendar.id, { data: newEntityData });
            const closeMenu = useMenuStore.getState().closeGroup;
            closeMenu('custom-menu');
        };

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Solar', icon: 'star', action: () => onSelectType('solar') },
                    { label: 'Lunar', icon: 'moon', action: () => onSelectType('lunar') },
                    { label: 'Lunisolar', icon: 'lunisolar', action: () => onSelectType('lunisolar') },
                    { label: 'Fixed', icon: 'calendar', action: () => onSelectType('fixed') },
                    { label: 'Epoch', icon: 'era', action: () => onSelectType('epoch') },
                ]}
            ]
        });
    }, [ calendar ]);

    return <Column style={{borderBottom: `2px solid ${colors?.bg}`, padding: 5, gap: 5}}>
        <Row>
            <div>Calendar Type</div>
            <GSpacer />
            <Icon value='down' flip={true} label={capitalize(calendar?.data?.calendarType)} bg={colors?.bg2} hvBg={colors?.bg3}
                style={{padding: '0px 5px', borderRadius: 5}} onClick={selectCalendarType} />
        </Row>


    </Column>
};



