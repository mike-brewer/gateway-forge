import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from 'motion/react';
import { Column, Icon, Row } from "../../common/dom"
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useStateStore } from "../../stores/useStateStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { CartographyToolbar } from "./CartographyToolbar";
import { CartographySurface } from "./surface/CartographySurface";
import { CartographyLayersControl } from "./controls/CartographyLayersControl";
import { useHistory } from "../../utils/history";
import { CartographySystem, useSystemData } from "./system/CartographySystem";
import { SystemPanel } from "./system/SystemPanel";
import { CartographyPlanet } from "./planet/CartographyPlanet";
import { PlanetPanel } from "./planet/PlanetPanel";


const workspaceStyle = { flexGrow: 1, overflow: "hidden" };


export const CartographyWorkspace = ({ colors, layoutIndex, resizeDeps, entityId }) => {
    const calendarId   = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarId);
    const calendar     = useEntitiesStore((s) => s.byId[calendarId]);
    const updateLayout = useStateStore((s) => s.updateLayout);
    const mapView      = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.mapView ?? "surface");
    const cartographyPanel = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.cartographyPanel);
    const systemPanel  = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.systemPanel);
    const planetPanel  = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.planetPanel);
    const systemZoomToSelected = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.systemZoomToSelected ?? false);
    const { setScope, pushHistory } = useHistory();
    const pixiAppRef = useRef(null);

    const [selectedId, setSelectedId] = useState(null);

    const systemHook = useSystemData({ entityId, pushHistory, calendar, layoutIndex });
    
    useEffect(() => {
        setScope(`${entityId} - ${mapView} view`);
    }, [mapView, entityId, setScope]);
    

    useEffect(() => {
        if (calendar?.deleted_at) {
            updateLayout(layoutIndex, { calendarId: null });
        }
    }, [calendar?.deleted_at, layoutIndex, updateLayout]);


    useEffect(() => {
        if (cartographyPanel === 'layers' && mapView !== 'surface' && mapView !== 'planet') {
            updateLayout(layoutIndex, { cartographyPanel: null });
        }
    }, [mapView, cartographyPanel, layoutIndex, updateLayout]);


    if (!entityId) {
        return <Row style={workspaceStyle}>
            <CartographyNoEntityOpened colors={colors} layoutIndex={layoutIndex} />
        </Row>;
    }

    return <Row style={workspaceStyle}>
        {cartographyPanel === 'layers' && <CartographyLayersControl layoutIndex={layoutIndex} colors={colors} entityId={entityId} pushHistory={pushHistory} />}
        {mapView === 'planet' && planetPanel === 'panel' && <PlanetPanel entityId={entityId} colors={colors} />}
        {mapView === 'system' && systemPanel === 'panel' && (
            <SystemPanel
                systemData={systemHook.systemData}
                selectedId={selectedId}
                onSelect={setSelectedId}
                colors={colors}
                updateCenter={systemHook.updateCenter}
                updateLighting={systemHook.updateLighting}
                addOrbital={systemHook.addOrbital}
                addSubOrbital={systemHook.addSubOrbital}
                updateOrbital={systemHook.updateOrbital}
                removeOrbital={systemHook.removeOrbital}
                zoomToSelected={systemZoomToSelected}
                onToggleZoomToSelected={() => updateLayout(layoutIndex, { systemZoomToSelected: !systemZoomToSelected })}
            />
        )}

        
        <Column style={{flexGrow: 1, overflow: 'hidden', position: 'relative'}}>
            <CartographyToolbar
                calendar={calendar}
                layoutIndex={layoutIndex}
                colors={colors}
                mapView={mapView}
                entityId={entityId}
                pixiAppRef={pixiAppRef}
            />
            {mapView === "surface" && <CartographySurface layoutIndex={layoutIndex} colors={colors} entityId={entityId} pushHistory={pushHistory} calendar={calendar} pixiAppRef={pixiAppRef} />}
            {mapView === "planet" && <CartographyPlanet layoutIndex={layoutIndex} colors={colors} entityId={entityId} />}
            {mapView === "system" && <CartographySystem layoutIndex={layoutIndex} colors={colors} entityId={entityId} pushHistory={pushHistory} calendar={calendar} selectedId={selectedId} onSelect={setSelectedId} updateOrbital={systemHook.updateOrbital} addSubOrbital={systemHook.addSubOrbital} removeOrbital={systemHook.removeOrbital} />}
            {mapView === "galaxy" && <Column style={{ flexGrow: 1, alignItems: "center", justifyContent: "center" }}><span style={{ color: colors?.text3 }}>Galaxy view — coming soon</span></Column>}

        </Column>
    </Row>
};


// ─── NoEntityOpened ──────────────────────────────────────────────────
const DRAG_MIME   = 'text/plain';
const DRAG_PREFIX = 'entity:';

function entityHasMapData(entity) {
    if (!entity || entity.deleted_at) return false;
    const d = entity.data;
    if (!d) return false;
    // Surface map layers
    if (Array.isArray(d.mapLayers) && d.mapLayers.length > 0) return true;
    // Planet view
    if (d.planetBaseImage) return true;
    // System view
    if (d.system) return true;
    return false;
}

const CartographyNoEntityOpened = ({ colors, layoutIndex }) => {
    const [dragOver, setDragOver] = useState(false);
    const [filter, setFilter]     = useState('');

    const allIds = useEntitiesStore((s) => s.allIds);
    const byId   = useEntitiesStore((s) => s.byId);

    const mapEntities = useMemo(() =>
        allIds.map(id => byId[id]).filter(entityHasMapData)
            .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [allIds, byId]);

    const filtered = useMemo(() => {
        if (!filter.trim()) return mapEntities;
        const q = filter.trim().toLowerCase();
        return mapEntities.filter(e =>
            (e.name || '').toLowerCase().includes(q) ||
            (e.type || '').toLowerCase().includes(q)
        );
    }, [mapEntities, filter]);

    const openEntity = useCallback((entityId) => {
        const updateLayout = useStateStore.getState().updateLayout;
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened ?? [];
        const next = [entityId, ...recent.filter((id) => id !== entityId)].filter(Boolean);
        updateLayout(layoutIndex, { entityId, recentlyOpened: next });
    }, [layoutIndex]);

    const onCreateNew = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('entity-create', {
            type: 'entity-create',
            position: { x: e.clientX, y: e.clientY },
            onCreateEntity: (newEntity) => openEntity(newEntity.id),
        });
    }, [openEntity]);

    const handleDragOver = useCallback((e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setDragOver(true); }
    }, []);
    const handleDragLeave = useCallback(() => setDragOver(false), []);
    const handleDrop = useCallback((e) => {
        e.preventDefault(); setDragOver(false);
        const raw = e.dataTransfer.getData(DRAG_MIME) || '';
        if (!raw.startsWith(DRAG_PREFIX)) return;
        const entityId = raw.slice(DRAG_PREFIX.length);
        if (entityId) openEntity(entityId);
    }, [openEntity]);

    const headerCell = (label, flex = 1) => (
        <div style={{
            flex, padding: '6px 12px',
            fontSize: '0.72em', fontWeight: 600, textTransform: 'uppercase',
            letterSpacing: '0.06em', opacity: 0.4, userSelect: 'none',
        }}>{label}</div>
    );

    return (
        <Column
            style={{ flexGrow: 1, overflow: 'hidden', position: 'relative' }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            {/* toolbar */}
            <Row style={{
                padding: '10px 16px', gap: 10, alignItems: 'center',
                borderBottom: `1px solid ${colors?.bg3}`,
                opacity: dragOver ? 0.4 : 1, transition: 'opacity 0.15s',
            }}>
                <Icon value='add' label='New' size='1em'
                    style={{ borderRadius: 6, padding: '4px 10px', fontSize: '0.85em', flexShrink: 0 }}
                    bg={colors?.bg2} hvBg={colors?.bg3}
                    onClick={onCreateNew}
                />
                <Icon value='search' size='1em' style={{ opacity: 0.4, flexShrink: 0 }} />
                <input
                    value={filter}
                    onChange={e => setFilter(e.target.value)}
                    placeholder='Filter by name or type…'
                    style={{
                        flex: 1, background: 'transparent', border: 'none', outline: 'none',
                        color: colors?.fg, fontSize: '0.88em',
                    }}
                />
                <span style={{ fontSize: '0.75em', opacity: 0.35, whiteSpace: 'nowrap' }}>
                    {filtered.length} {filtered.length === 1 ? 'map' : 'maps'}
                </span>
            </Row>

            {/* column headers */}
            <Row style={{
                borderBottom: `1px solid ${colors?.bg3}`,
                background: colors?.bg1,
                flexShrink: 0,
            }}>
                {headerCell('Name', 3)}
                {headerCell('Type', 2)}
                {headerCell('Map Data', 2)}
            </Row>

            {/* rows */}
            {mapEntities.length === 0 ? (
                <Column style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10, opacity: 0.4 }}>
                    <Icon value='map' size='2em' />
                    <div style={{ fontSize: '0.9em' }}>No maps yet</div>
                    <div style={{ fontSize: '0.78em', opacity: 0.6 }}>Drag an entity here to open it</div>
                </Column>
            ) : (
                <Column style={{ flex: 1, overflowY: 'auto' }}>
                    {filtered.map((entity, i) => (
                        <AllMapsTableRow
                            key={entity.id}
                            entity={entity}
                            index={i}
                            colors={colors}
                            onClick={() => openEntity(entity.id)}
                        />
                    ))}
                    {filtered.length === 0 && (
                        <Column style={{ padding: 32, alignItems: 'center', opacity: 0.4 }}>
                            <div style={{ fontSize: '0.88em' }}>No results for "{filter}"</div>
                        </Column>
                    )}
                </Column>
            )}

            {dragOver && (
                <div style={{
                    position: 'absolute', inset: 0, display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    background: colors?.bg1 + 'cc',
                    border: `2px dashed ${colors?.fg}`,
                    borderRadius: 8, margin: 8,
                    fontSize: '1.05em', opacity: 0.9, pointerEvents: 'none',
                }}>Drop entity to open</div>
            )}
        </Column>
    );
};

const AllMapsTableRow = ({ entity, index, colors, onClick }) => {
    const [hover, setHover] = useState(false);
    const hasSurface = Array.isArray(entity.data?.mapLayers) && entity.data.mapLayers.length > 0;
    const hasPlanet = !!(entity.data?.planetBaseImage);
    const hasSystem = !!(entity.data?.system);
    const typeLabel = entity.type
        ? entity.type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : 'Entity';

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.15, delay: Math.min(index * 0.02, 0.3) } }}
            onClick={onClick}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            style={{
                display: 'flex', flexDirection: 'row', alignItems: 'center',
                cursor: 'pointer',
                background: hover ? colors?.bg2 : 'transparent',
                borderBottom: `1px solid ${colors?.bg2}`,
                transition: 'background 0.1s',
                minHeight: 38,
            }}
        >
            {/* Name */}
            <Row style={{ flex: 3, padding: '6px 12px', gap: 7, alignItems: 'center', overflow: 'hidden' }}>
                <Icon value={entity.type || 'map'} size='1.05em' style={{ flexShrink: 0, opacity: 0.7 }} />
                <span style={{
                    fontSize: '0.88em', fontWeight: 500,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>{entity.name || 'Unnamed'}</span>
            </Row>
            {/* Type */}
            <div style={{
                flex: 2, padding: '6px 12px',
                fontSize: '0.82em', opacity: 0.55,
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>{typeLabel}</div>
            {/* Map Data */}
            <Row style={{ flex: 2, padding: '6px 12px', gap: 4, flexWrap: 'wrap' }}>
                {hasSurface && <span style={{
                    fontSize: '0.68em', color: colors?.green,
                    background: colors?.green + '22', borderRadius: 4, padding: '2px 6px',
                }}>Surface</span>}
                {hasPlanet && <span style={{
                    fontSize: '0.68em', color: colors?.blue,
                    background: colors?.blue + '22', borderRadius: 4, padding: '2px 6px',
                }}>Planet</span>}
                {hasSystem && <span style={{
                    fontSize: '0.68em', color: colors?.orange ?? colors?.yellow,
                    background: (colors?.orange ?? colors?.yellow) + '22', borderRadius: 4, padding: '2px 6px',
                }}>System</span>}
                {!hasSurface && !hasPlanet && !hasSystem && (
                    <span style={{ fontSize: '0.68em', fontStyle: 'italic', color: colors?.text_dark, opacity: 0.5 }}>—</span>
                )}
            </Row>
        </motion.div>
    );
};
