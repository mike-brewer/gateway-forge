import { useCallback, useMemo, useRef, useEffect } from "react"
import { Column, Icon, Row } from "../../common/dom"
import { useMenuStore } from "../../stores/useMenuStore";
import { useLayoutState, useStateStore } from "../../stores/useStateStore";
import { useTypesStore } from "../../stores/useTypesStore";
import { capitalize } from "../../utils/helpers";




export const NetworkToolbar = ({ layoutIndex, colors }) => {
    const openMenu = useMenuStore.getState().openRoot;
    const layout = useLayoutState(layoutIndex);
    const updateLayout = useStateStore((s) => s.updateLayout);
    const showDocuments = !!layout?.networkShowDocuments;
    const hideUnconnected = !!layout?.networkHideUnconnected;

    // Multi-select type/subtype filters (arrays)
    const filterTypes = useMemo(() => layout?.networkFilterTypes || [], [layout?.networkFilterTypes]);
    const filterSubtypes = useMemo(() => layout?.networkFilterSubtypes || [], [layout?.networkFilterSubtypes]);

    const entityTypes = useTypesStore((s) => s.types?.entity || {});
    const allEntityTypeKeys = useMemo(() => Object.keys(entityTypes).sort((a, b) => a.localeCompare(b)), [entityTypes]);

    // Subtypes available across all selected types
    const availableSubtypeKeys = useMemo(() => {
        const set = new Set();
        for (const t of (filterTypes.length ? filterTypes : allEntityTypeKeys)) {
            Object.keys(entityTypes?.[t]?.subtypes || {}).forEach((s) => set.add(s));
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [filterTypes, allEntityTypeKeys, entityTypes]);

    // Refs for realtime menu updates
    const filterTypesRef = useRef(filterTypes);
    const filterSubtypesRef = useRef(filterSubtypes);
    const allEntityTypeKeysRef = useRef(allEntityTypeKeys);
    const availableSubtypeKeysRef = useRef(availableSubtypeKeys);
    useEffect(() => { filterTypesRef.current = filterTypes; }, [filterTypes]);
    useEffect(() => { filterSubtypesRef.current = filterSubtypes; }, [filterSubtypes]);
    useEffect(() => { allEntityTypeKeysRef.current = allEntityTypeKeys; }, [allEntityTypeKeys]);
    useEffect(() => { availableSubtypeKeysRef.current = availableSubtypeKeys; }, [availableSubtypeKeys]);

    const toggleDocuments = useCallback(() => {
        updateLayout(layoutIndex, { networkShowDocuments: !showDocuments });
    }, [updateLayout, layoutIndex, showDocuments]);

    const toggleHideUnconnected = useCallback(() => {
        updateLayout(layoutIndex, { networkHideUnconnected: !hideUnconnected });
    }, [updateLayout, layoutIndex, hideUnconnected]);

    const openTypeFilter = useCallback((e) => {
        const pos = { position: { x: e.clientX, y: e.clientY } };

        const buildAndOpen = (p) => {
            const cur = filterTypesRef.current;
            const keys = allEntityTypeKeysRef.current;
            const sections = [{
                bottomBorder: cur.length > 0,
                options: keys.map((t) => ({
                    label: capitalize(t),
                    icon: t,
                    color: cur.includes(t) ? colors?.blue : undefined,
                    action: () => {
                        const next = cur.includes(t)
                            ? cur.filter((x) => x !== t)
                            : [...cur, t];
                        filterTypesRef.current = next;
                        updateLayout(layoutIndex, { networkFilterTypes: next, networkFilterSubtypes: [] });
                        filterSubtypesRef.current = [];
                        requestAnimationFrame(() => buildAndOpen(p));
                    },
                })),
            }];
            if (cur.length > 0) {
                sections.push({ bottomBorder: false, options: [
                    { label: 'Clear filter', icon: 'close', color: colors?.red, action: () => {
                        filterTypesRef.current = [];
                        filterSubtypesRef.current = [];
                        updateLayout(layoutIndex, { networkFilterTypes: [], networkFilterSubtypes: [] });
                    }},
                ]});
            }
            openMenu('network-type-filter-menu', { type: 'custom-menu', ...p, sections });
        };

        buildAndOpen(pos);
    }, [openMenu, layoutIndex, updateLayout, colors]);

    const openSubtypeFilter = useCallback((e) => {
        const pos = { position: { x: e.clientX, y: e.clientY } };

        const buildAndOpen = (p) => {
            const cur = filterSubtypesRef.current;
            const keys = availableSubtypeKeysRef.current;
            if (!keys.length) return;
            const sections = [{
                bottomBorder: cur.length > 0,
                options: keys.map((t) => ({
                    label: capitalize(t),
                    icon: t,
                    color: cur.includes(t) ? colors?.blue : undefined,
                    action: () => {
                        const next = cur.includes(t)
                            ? cur.filter((x) => x !== t)
                            : [...cur, t];
                        filterSubtypesRef.current = next;
                        updateLayout(layoutIndex, { networkFilterSubtypes: next });
                        requestAnimationFrame(() => buildAndOpen(p));
                    },
                })),
            }];
            if (cur.length > 0) {
                sections.push({ bottomBorder: false, options: [
                    { label: 'Clear subtypes', icon: 'close', color: colors?.red, action: () => {
                        filterSubtypesRef.current = [];
                        updateLayout(layoutIndex, { networkFilterSubtypes: [] });
                    }},
                ]});
            }
            openMenu('network-subtype-filter-menu', { type: 'custom-menu', ...p, sections });
        };

        buildAndOpen(pos);
    }, [openMenu, layoutIndex, updateLayout, colors]);

    const selectRelationType = useCallback((e) => {
        openMenu('network-relation-type-menu', {
            type: 'relation-type-select-menu',
            anchorRect: e.target.getBoundingClientRect(),
            position: {
                x: e.clientX,
                y: e.clientY
            },
            onSelectType: (type) => {
                updateLayout(layoutIndex, { networkRelationType: type });
            },
            ensureTypes: ['contains'],
            selectedRelationType: layout?.networkRelationType || 'contains'
        });
    }, [openMenu, layout, layoutIndex, updateLayout]);

    const typeLabel = filterTypes.length === 0 ? 'All Types'
        : filterTypes.length === 1 ? capitalize(filterTypes[0])
        : `${filterTypes.length} types`;

    const subtypeLabel = filterSubtypes.length === 0 ? 'All Subtypes'
        : filterSubtypes.length === 1 ? capitalize(filterSubtypes[0])
        : `${filterSubtypes.length} subtypes`;

    return <Column style={{position: 'absolute', top: 0, left: 0, right: 0, margin: 5, zIndex: 1000, pointerEvents: 'none', fontSize: '0.9em'}}>
        <Row style={{gap: 5}}>
            
            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', pointerEvents: 'auto'}}>
                <Icon value='down' flip={true} label={capitalize(layout?.networkRelationType || 'contains')} hvBg={colors?.bg3} style={{padding: 3}} 
                    onClick={selectRelationType} />
            </Row>

            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', pointerEvents: 'auto'}}>
                <Icon value='document' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, opacity: showDocuments ? 1 : 0.5}} 
                    onClick={toggleDocuments} selected={showDocuments} labelMarginLeft={0} title='Show/Hide Documents' />
                <Icon value={hideUnconnected ? 'link' : 'unlink'} hvBg={colors?.bg3} style={{padding: '5px', opacity: hideUnconnected ? 1 : 0.5}} 
                    onClick={toggleHideUnconnected} selected={hideUnconnected} title='Show/Hide Unconnected' />
            
                <div style={{height: '100%', borderLeft: `2px solid ${colors?.bg}`}} />
                
                <Icon value={filterTypes.length === 1 ? filterTypes[0] : 'filter'}
                    label={typeLabel} hvBg={colors?.bg3}
                    style={{padding: '5px 10px 5px 5px', opacity: filterTypes.length ? 1 : 0.5}}
                    selected={filterTypes.length > 0}
                    onClick={openTypeFilter} />

                {filterTypes.length > 0 && availableSubtypeKeys.length > 0 && <>
                    <div style={{height: '100%', borderLeft: `2px solid ${colors?.bg}`}} />
                    <Icon value={filterSubtypes.length === 1 ? filterSubtypes[0] : 'down'}
                        flip={filterSubtypes.length === 0}
                        label={subtypeLabel} hvBg={colors?.bg3}
                        style={{padding: '5px 10px 5px 5px', opacity: filterSubtypes.length ? 1 : 0.5}}
                        selected={filterSubtypes.length > 0}
                        onClick={openSubtypeFilter} />
                </>}
            </Row>
        </Row>
    
    </Column>
};