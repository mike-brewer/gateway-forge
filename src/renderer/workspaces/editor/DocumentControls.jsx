import { useCallback } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import { DateInput } from "../../common/input";
import { useStateStore } from "../../stores/useStateStore";
import { toUniversalAbs, fromUniversalAbs } from "../calendar/utils/structure";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { getAllEntities } from "../../utils/helpers";
import { useMemo } from "react";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";
import { mixHexColors } from "../../utils/colors";




export const DocumentControls = ({ doc, calendar, colors, layoutIndex, updateEditor, showDocumentControls, editorType }) => {
    const date = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date);
    const start = useMemo(() => doc?.data?.start, [doc]);
    const end = useMemo(() => doc?.data?.end, [doc]);
    const pov = useMemo(() => {
        if (!doc?.data?.pov?.entityId) return null;
        const ent = useEntitiesStore.getState().byId[doc.data.pov.entityId];
        return ent || null;
    }, [doc]);

    const getEntityColor = useGetEntityColor(colors);

    // Derive display values from universal abs so dates render correctly for the active calendar
    const startDisplay = useMemo(() => {
        if (!start) return null;
        if (start.abs != null && calendar) {
            const local = fromUniversalAbs(calendar, start.abs);
            return { ...start, ...local };
        }
        return start;
    }, [start, calendar]);

    const endDisplay = useMemo(() => {
        if (!end) return null;
        if (end.abs != null && calendar) {
            const local = fromUniversalAbs(calendar, end.abs);
            return { ...end, ...local };
        }
        return end;
    }, [end, calendar]);


    const addStartDate = useCallback(() => {
        if (!calendar) return;
        const newAbs = toUniversalAbs(calendar, date);
        const updateData = {
            ...(doc.data || {}),
            start: {
                type: 'date',
                ...date,
                abs: newAbs
            }
        };
        useDocumentsStore.getState().update(doc.id, { data: updateData });
    }, [date, calendar, doc]);

    const addEndDate = useCallback(() => {
        if (!calendar) return;
        // Default end date to match start
        const startLocal = start?.abs != null
            ? fromUniversalAbs(calendar, start.abs)
            : { day: date?.day ?? 1, month: date?.month ?? 0, year: date?.year ?? 0 };
        const endDate = {
            type: 'date',
            day: startLocal.day ?? 1,
            ...(startLocal.intercalaryId
                ? { intercalaryId: startLocal.intercalaryId }
                : { month: startLocal.month ?? 0 }
            ),
            year: startLocal.year ?? 0,
            abs: start?.abs ?? toUniversalAbs(calendar, startLocal)
        };
        const updateData = {
            ...(doc.data || {}),
            end: endDate
        };
        useDocumentsStore.getState().update(doc.id, { data: updateData });
    }, [date, calendar, doc, start]);

    const onUpdateStartDate = useCallback((patch) => {
        if (!calendar) return;
        const newDate = { ...doc.data?.start, ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 })
        });

        const updatedData = {
            ...(doc.data || {}),
            start: { ...newDate, abs: newAbs }
        };

        // If start moves after end, remove end date
        if (doc.data?.end && newAbs != null) {
            const endAbs = doc.data.end.abs;
            if (endAbs != null && newAbs > endAbs) {
                updatedData.end = null;
            }
        }

        useDocumentsStore.getState().update(doc.id, { data: updatedData });
    }, [doc, calendar]);

    const onUpdateEndDate = useCallback((patch) => {
        if (!calendar) return;
        const newDate = { ...doc.data?.end, ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 })
        });

        // If end moves before start, remove end date instead
        if (doc.data?.start && newAbs != null) {
            const startAbs = doc.data.start.abs;
            if (startAbs != null && newAbs < startAbs) {
                useDocumentsStore.getState().update(doc.id, {
                    data: { ...(doc.data || {}), end: null }
                });
                return;
            }
        }

        useDocumentsStore.getState().update(doc.id, {
            data: {
                ...(doc.data || {}),
                end: { ...newDate, abs: newAbs }
            }
        });
    }, [doc, calendar]);


    const povSearch = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;

        const entities = getAllEntities();

        const onUpdate = (val) => {
            const updateData = {
                ...(doc.data || {}),
                pov: val ? { entityId: val.id } : null
            };
            useDocumentsStore.getState().update(doc.id, { data: updateData });
            
        }


        openMenu('pov-search-menu', {
            type: 'select-entity-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            onRemove: () => { onUpdate(null);},
            onSelectEntity: (ent) => { onUpdate(ent); },
            collection: entities.map(ent => ({ label: ent.name, icon: ent?.subtype || ent?.type, value: ent })),
        });
    }, [doc?.data, updateEditor]);


    const openStartMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('start-date-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'Delete Start Date', icon: 'delete', color: colors?.red, action: () => {
                        const updateData = {
                            ...(doc.data || {}),
                            start: null,
                            end: null
                        };
                        useDocumentsStore.getState().update(doc.id, { data: updateData });
                        useMenuStore.getState().closeGroup('start-date-menu');
                    }}
                ]}
            ]
        });
                
    }, [doc, colors]);


    const openEndMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('end-date-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'Delete End Date', icon: 'delete', color: colors?.red, action: () => {
                        const updateData = {
                            ...(doc.data || {}),
                            end: null
                        };
                        useDocumentsStore.getState().update(doc.id, { data: updateData });
                        useMenuStore.getState().closeGroup('end-date-menu');
                    }}
                ]}
            ]
        });
                
    }, [doc, colors]);


    
            

    return <Column style={{padding: 5, margin: '5px 10px', borderRadius: 5, background: colors?.bg1, fontSize: '0.7em'}}>
        <Row style={{flexWrap: 'wrap', gap: 5, alignItems: 'center'}}>
            {!calendar && <Row style={{alignItems: 'center', gap: 5, background: colors?.bg2, borderRadius: 5, padding: '5px 10px', pointerEvents: 'all'}}>
                <Icon value='warning' size='1.2em' color={colors?.yellow} />
                <div>No Calendar</div>
            </Row>}
            
            {calendar && <Row style={{gap: 5}}>
                {!start && <Icon value='add' label='Add Start Date' bg={colors?.bg2} style={{borderRadius: 4, padding: '5px 10px 5px 5px'}}
                    hvBg={colors?.bg3} onClick={addStartDate} />}
                {start && <DateInput value={startDisplay} onUpdate={onUpdateStartDate} calendar={calendar} colors={colors} borderColor={colors?.bg1} bg={colors?.bg2} hvBg={colors?.bg3} padding={5} />}


                
                <Row>
                    
                    {start && <Icon value='start' size='1.5em' fillOnHover={true} onClick={openStartMenu}  />}
                    {start && end && <Icon value='end' size='1.5em' fillOnHover={true} onClick={openEndMenu} />}
                </Row>
                

                {start && !end && <Icon value='add' label='Add End Date' bg={colors?.bg2} style={{borderRadius: 4, padding: '5px 10px 5px 5px'}}
                    hvBg={colors?.bg3} onClick={addEndDate} />}
                {start && end && <DateInput value={endDisplay} onUpdate={onUpdateEndDate} calendar={calendar} colors={colors} borderColor={colors?.bg1} bg={colors?.bg2} hvBg={colors?.bg3} padding={5} />}
            </Row>}


            <GSpacer />
            <Row style={{}}>
                {!pov && <Icon value='add' label='Add POV' bg={colors?.bg2} style={{borderRadius: 4, padding: '5px 10px 5px 5px'}} 
                    hvBg={colors?.bg3} onClick={povSearch} />}

                {pov && <div style={{margin: 'auto 10px'}}>POV</div>}
                {pov && <Icon value={pov?.subtype || pov?.type || 'entity'} label={pov.name} bg={mixHexColors(getEntityColor(pov), colors?.bg2, 90)} style={{borderRadius: 4, padding: '5px 10px 5px 5px'}}
                    hvBg={colors?.bg3} onClick={povSearch} color={getEntityColor(pov)} />}
            </Row>
        </Row>


    </Column>
};