import { useCallback, useMemo } from "react";
import { Column, GSpacer, Icon, Row } from "../common/dom";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useMenuStore } from "../stores/useMenuStore";




export const CalendarPhasesMenu = ({ menu, onClose, colors }) => {
    const calendarId = menu?.calendarId;
    const cycleId = menu?.cycleId;

    const calendar = useEntitiesStore((s) => s.byId[calendarId]);

    const cycle = useMemo(() => {
        return calendar?.data?.cycles?.find(c => c.id === cycleId);
    }, [calendar, cycleId]);


    const closeSubMenu = useCallback(() => {
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('calendar-phases-menu-sub');
    }, []);


    const onSelectPhaseCount = useCallback((count) => {
        const updateEntity = useEntitiesStore.getState().update;

        const updatedCycles = calendar?.data?.cycles?.map(c => {
            if (c.id === cycleId) {
                return {
                    ...c,
                    phaseCount: count
                }
            }
            return c;
        });

        updateEntity(calendarId, { data: { ...calendar?.data, cycles: updatedCycles } });
    }, [calendar, calendarId, cycleId]);


    const phaseCount = useMemo(() => {
        return cycle?.phaseCount ?? 2;
    }, [cycle?.phaseCount]);



    return <Column onMouseDown={closeSubMenu}>
        <Row style={{padding: '5px 10px', alignItems: 'center', background: colors?.bg2, gap: 10}}>
            <b>Phase Count</b>
            <GSpacer />
            

        </Row>

        <Column style={{padding: 10, gap: 10, fontSize: '0.9em'}}>
            <Row style={{borderRadius: 5, background: colors?.bg2, overflow: 'hidden'}}>
                <Icon label='2' hvBg={colors?.bg3} labelMarginLeft={0} style={{padding: '5px 10px'}} onClick={() => onSelectPhaseCount(2)} 
                    selected={phaseCount === 2} />
                <Icon label='4' hvBg={colors?.bg3} labelMarginLeft={0} style={{padding: '5px 10px'}} onClick={() => onSelectPhaseCount(4)} 
                    selected={phaseCount === 4} />
                <Icon label='6' hvBg={colors?.bg3} labelMarginLeft={0} style={{padding: '5px 10px'}} onClick={() => onSelectPhaseCount(6)} 
                    selected={phaseCount === 6} />
                <Icon label='8' hvBg={colors?.bg3} labelMarginLeft={0} style={{padding: '5px 10px'}} onClick={() => onSelectPhaseCount(8)} 
                    selected={phaseCount === 8} />
                <Icon label='10' hvBg={colors?.bg3} labelMarginLeft={0} style={{padding: '5px 10px'}} onClick={() => onSelectPhaseCount(10)} 
                    selected={phaseCount === 10} />
                <Icon label='12' hvBg={colors?.bg3} labelMarginLeft={0} style={{padding: '5px 10px'}} onClick={() => onSelectPhaseCount(12)} 
                    selected={phaseCount === 12} />
                <Icon label='14' hvBg={colors?.bg3} labelMarginLeft={0} style={{padding: '5px 10px'}} onClick={() => onSelectPhaseCount(14)} 
                    selected={phaseCount === 14} />
            </Row>
        </Column>
    </Column>

};


