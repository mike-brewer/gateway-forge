import { useCallback, useMemo, useRef } from "react";
import { Column, Icon, Row } from "../../../common/dom";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useStateStore } from "../../../stores/useStateStore";
import { SystemScene } from "./SystemScene";
import { SelectedOrbitalInfo } from "./SystemPanel";
import { createOrbital, defaultSystemData, defaultLighting, resolveCalendarSteps, updateOrbitalInList, removeOrbitalFromList, addSubOrbitalToList } from "./utils";
import { toAbsoluteDate } from "../../calendar/utils/structure";


/** Hook that owns all system data logic — shared between panel & scene */
export const useSystemData = ({ entityId, pushHistory, calendar, layoutIndex }) => {
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    const updateEntity = useEntitiesStore((s) => s.update);
    const layoutDate = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date);

    const systemData = useMemo(() => {
        return entity?.data?.system ?? defaultSystemData();
    }, [entity?.data?.system]);

    const absoluteDay = useMemo(() => {
        if (!calendar || !layoutDate) return 0;
        return toAbsoluteDate(calendar, layoutDate) ?? 0;
    }, [calendar, layoutDate]);

    /* Resolve entity names into orbital labels for the 3D scene */
    // Subscribe to the byId map reference directly — Zustand only changes this
    // reference when an entity actually mutates, so the selector always returns
    // the same cached object reference and React's useSyncExternalStore is satisfied.
    const entitiesById = useEntitiesStore((s) => s.byId);

    const resolvedSystemData = useMemo(() => {
        const resolveNames = (orbitals) => orbitals.map((orb) => {
            let displayLabel = orb.label;
            if (orb.entityId && entitiesById[orb.entityId]?.name) {
                displayLabel = entitiesById[orb.entityId].name;
            }
            const resolved = { ...orb, label: displayLabel };
            if (resolved.orbitals?.length) {
                resolved.orbitals = resolveNames(resolved.orbitals);
            }
            return resolved;
        });

        const calendarResolved = !systemData?.orbitals?.length
            ? systemData
            : { ...systemData, orbitals: resolveCalendarSteps(systemData.orbitals, absoluteDay) };

        const centerLabel = calendarResolved.center?.entityId && entitiesById[calendarResolved.center.entityId]?.name
            ? entitiesById[calendarResolved.center.entityId].name
            : calendarResolved.center?.label;

        return {
            ...calendarResolved,
            center: { ...calendarResolved.center, label: centerLabel },
            orbitals: resolveNames(calendarResolved.orbitals ?? []),
        };
    }, [systemData, absoluteDay, entitiesById]);

    const pushHistoryRef = useRef(pushHistory);
    pushHistoryRef.current = pushHistory;

    const updateCenter = useCallback(
        (patch) => {
            const sys = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
            const oldCenter = { ...sys.center };
            const newCenter = { ...sys.center, ...patch };
            updateEntity(entityId, { data: { system: { ...sys, center: newCenter } } });
            pushHistoryRef.current?.({
                type: "Edit Center",
                undo: () => updateEntity(entityId, { data: { system: { ...(useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData()), center: oldCenter } } }),
                redo: () => updateEntity(entityId, { data: { system: { ...(useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData()), center: newCenter } } }),
            });
        },
        [entityId, updateEntity]
    );

    const addOrbital = useCallback(() => {
        const sys = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
        const orb = createOrbital();
        const newOrbitals = [...(sys.orbitals || []), orb];
        updateEntity(entityId, { data: { system: { ...sys, orbitals: newOrbitals } } });
        pushHistoryRef.current?.({
            type: "Add Orbital",
            undo: () => {
                const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                updateEntity(entityId, { data: { system: { ...cur, orbitals: cur.orbitals.filter((o) => o.id !== orb.id) } } });
            },
            redo: () => {
                const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                updateEntity(entityId, { data: { system: { ...cur, orbitals: [...(cur.orbitals || []), orb] } } });
            },
        });
        return orb.id;
    }, [entityId, updateEntity]);

    const updateOrbital = useCallback(
        (orbId, patch) => {
            const sys = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
            const oldOrbitals = sys.orbitals || [];
            const newOrbitals = updateOrbitalInList(oldOrbitals, orbId, patch);
            updateEntity(entityId, { data: { system: { ...sys, orbitals: newOrbitals } } });
            pushHistoryRef.current?.({
                type: "Edit Orbital",
                undo: () => {
                    const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                    updateEntity(entityId, { data: { system: { ...cur, orbitals: oldOrbitals } } });
                },
                redo: () => {
                    const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                    updateEntity(entityId, { data: { system: { ...cur, orbitals: newOrbitals } } });
                },
            });
        },
        [entityId, updateEntity]
    );

    const removeOrbital = useCallback(
        (orbId) => {
            const sys = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
            const oldOrbitals = sys.orbitals || [];
            const newOrbitals = removeOrbitalFromList(oldOrbitals, orbId);
            updateEntity(entityId, { data: { system: { ...sys, orbitals: newOrbitals } } });
            pushHistoryRef.current?.({
                type: "Remove Orbital",
                undo: () => {
                    const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                    updateEntity(entityId, { data: { system: { ...cur, orbitals: oldOrbitals } } });
                },
                redo: () => {
                    const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                    updateEntity(entityId, { data: { system: { ...cur, orbitals: removeOrbitalFromList(cur.orbitals || [], orbId) } } });
                },
            });
            return orbId;
        },
        [entityId, updateEntity]
    );

    const addSubOrbital = useCallback(
        (parentId) => {
            const sys = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
            const orb = createOrbital({ orbitRadius: Math.round(2 + Math.random() * 4), size: 0.3, label: "Moon" });
            const oldOrbitals = sys.orbitals || [];
            const newOrbitals = addSubOrbitalToList(oldOrbitals, parentId, orb);
            updateEntity(entityId, { data: { system: { ...sys, orbitals: newOrbitals } } });
            pushHistoryRef.current?.({
                type: "Add Sub-Orbital",
                undo: () => {
                    const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                    updateEntity(entityId, { data: { system: { ...cur, orbitals: removeOrbitalFromList(cur.orbitals, orb.id) } } });
                },
                redo: () => {
                    const cur = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
                    updateEntity(entityId, { data: { system: { ...cur, orbitals: addSubOrbitalToList(cur.orbitals, parentId, orb) } } });
                },
            });
            return orb.id;
        },
        [entityId, updateEntity]
    );

    const updateLighting = useCallback(
        (patch) => {
            const sys = useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData();
            const oldLighting = { ...defaultLighting(), ...sys.lighting };
            const newLighting = { ...oldLighting, ...patch };
            updateEntity(entityId, { data: { system: { ...sys, lighting: newLighting } } });
            pushHistoryRef.current?.({
                type: "Edit Lighting",
                undo: () => updateEntity(entityId, { data: { system: { ...(useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData()), lighting: oldLighting } } }),
                redo: () => updateEntity(entityId, { data: { system: { ...(useEntitiesStore.getState().byId[entityId]?.data?.system ?? defaultSystemData()), lighting: newLighting } } }),
            });
        },
        [entityId, updateEntity]
    );

    return {
        systemData,
        resolvedSystemData,
        updateCenter,
        updateLighting,
        addOrbital,
        addSubOrbital,
        updateOrbital,
        removeOrbital,
    };
};


export const CartographySystem = ({ layoutIndex, colors, entityId, pushHistory, calendar, selectedId, onSelect, updateOrbital, addSubOrbital, removeOrbital }) => {
    const updateLayout = useStateStore((s) => s.updateLayout);
    const showOrbitPaths = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.systemShowOrbitPaths ?? true);
    const showLabels = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.systemShowLabels ?? true);
    const zoomToSelected = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.systemZoomToSelected ?? false);
    const { resolvedSystemData, systemData } = useSystemData({ entityId, pushHistory, calendar, layoutIndex });

    const toggleOrbitPaths = useCallback(() => {
        updateLayout(layoutIndex, { systemShowOrbitPaths: !showOrbitPaths });
    }, [showOrbitPaths, layoutIndex, updateLayout]);

    const toggleLabels = useCallback(() => {
        updateLayout(layoutIndex, { systemShowLabels: !showLabels });
    }, [showLabels, layoutIndex, updateLayout]);

    return <Column style={{ flexGrow: 1, overflow: 'hidden', position: 'relative', zIndex: 0 }}>
        <SystemScene
            systemData={resolvedSystemData}
            selectedId={selectedId}
            onSelect={onSelect}
            showOrbitPaths={showOrbitPaths}
            showLabels={showLabels}
            zoomToSelected={zoomToSelected}
            colors={colors}
        />
        <Row style={{ position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 5, gap: 5 }}>
            <Row style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden' }}>
                <Icon value='orbit' size='1.2em' style={{ padding: 5 }} hvBg={colors?.bg3} fillOnHover={true} selected={showOrbitPaths} onClick={toggleOrbitPaths} title='Toggle orbit paths' />
                <Icon value='text' size='1.2em' style={{ padding: 5 }} hvBg={colors?.bg3} fillOnHover={true} selected={showLabels} onClick={toggleLabels} title='Toggle labels' />
            </Row>
        </Row>
        <SelectedOrbitalInfo
            systemData={systemData}
            selectedId={selectedId}
            onSelect={onSelect}
            colors={colors}
            updateOrbital={updateOrbital}
            addSubOrbital={addSubOrbital}
            removeOrbital={removeOrbital}
        />
    </Column>
};