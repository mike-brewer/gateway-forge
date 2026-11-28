import { Component, use, lazy, useCallback, useEffect, useMemo, useRef, useState, startTransition, Suspense } from "react";
import { Column, GSpacer, Icon, Row } from "../common/dom"
import { useLayoutState, useStateStore } from "../stores/useStateStore"
import { useMenuStore } from "../stores/useMenuStore";
import { capitalize } from "../utils/helpers";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useWorkspaceViewers } from "../stores/useAwarenessStore";
import { useMember } from "../stores/useMembersStore";
import { useSelectEntity, useSelectWorkspace } from "../utils/hooks/useSelection";
import { shallow } from "zustand/shallow";
import { useGetEntityColor } from "../utils/hooks/useColorManagement";
import { HistoryProvider } from "../utils/history";
import { WorkspaceSkeleton } from "./WorkspaceSkeleton";

// Catches render errors inside a workspace pane so a single broken workspace
// shows an inline error message rather than freezing the spinner forever.
class WorkspaceErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('[WorkspaceErrorBoundary] Workspace render error:', error, info?.componentStack);
  }
  handleReset = () => this.setState({ hasError: false, error: null });
  render() {
    if (this.state.hasError) {
      const bg = this.props.colors?.bg || '#1a1a1a';
      const text = this.props.colors?.text || '#e0e0e0';
      return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          height: '100%', width: '100%', background: bg, color: text, gap: 12, padding: 24, textAlign: 'center' }}>
          <span style={{ fontSize: 14, opacity: 0.7 }}>Workspace failed to load</span>
          {this.state.error?.message && (
            <span style={{ fontSize: 11, opacity: 0.4, fontFamily: 'monospace', maxWidth: 320 }}>
              {this.state.error.message}
            </span>
          )}
          <button onClick={this.handleReset}
            style={{ marginTop: 4, padding: '4px 14px', fontSize: 12, cursor: 'pointer',
              background: 'transparent', border: `1px solid ${text}`, borderRadius: 4, color: text }}>
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}



const EditorWorkspace      = lazy(() => import("./editor/EditorWorkspace").then(m => ({ default: m.EditorWorkspace })));
const NetworkWorkspace     = lazy(() => import("./network/NetworkWorkspace").then(m => ({ default: m.NetworkWorkspace })));
const CalendarWorkspace    = lazy(() => import("./calendar/CalendarWorkspace").then(m => ({ default: m.CalendarWorkspace })));
const TimelineWorkspace    = lazy(() => import("./timeline/TimelineWorkspace").then(m => ({ default: m.TimelineWorkspace })));
const CartographyWorkspace = lazy(() => import("./cartography/CartographyWorkspace").then(m => ({ default: m.CartographyWorkspace })));
const CanvasWorkspace      = lazy(() => import("./canvas/CanvasWorkspace").then(m => ({ default: m.CanvasWorkspace })));
const AIWorkspace          = lazy(() => import("./ai/AIWorkspace").then(m => ({ default: m.AIWorkspace })));




const STATIC_ARRAY = Object.freeze([]);
const STATIC_OBJECT = Object.freeze({});
const DRAG_MIME = 'text/plain';
const ENTITY_DRAG_PREFIX = 'entity:';

export const LayoutController = ({ layoutIndex, colors, resizeDeps=[] }) => {
    const updateLayout = useStateStore((s) => s.updateLayout);
    const updateState = useStateStore((s) => s.update);
    const iconMode = useStateStore((s) => s.state?.ui?.workspaceIconMode ?? 'expanded');
    const getEntityColor = useGetEntityColor(colors);

    const entityId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.entityId);
    const workspace = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.workspace ?? 'editor');
    const lockedId = useStateStore((s) => {
        const l = s.state?.layouts?.[layoutIndex];
        const ws = l?.workspace ?? "editor";
        return l?.[ws]?.lockedId ?? null;
    });
    const linked = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.linked ?? false);
    const recentlyOpened = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.recentlyOpened ?? STATIC_ARRAY);
    const entity = useEntitiesStore((s) => s.byId[lockedId || entityId], shallow);
    const entityById = useEntitiesStore((s) => s.byId);
    const entitiesLoaded = useEntitiesStore((s) => s.isLoaded);
    const showRecentlyOpened = useStateStore((s) => s.state?.ui?.showRecentlyOpened);

    const effectiveEntityId = lockedId || entityId;
    const viewers = useWorkspaceViewers(workspace);


    useEffect(() => {
        if (!linked || !effectiveEntityId) return;

        const selected = useEntitiesStore.getState().byId[effectiveEntityId];
        if (!selected || selected.deleted_at) return;

        const currentOpened = useStateStore.getState().state?.openedId;
        if (currentOpened === effectiveEntityId) return;

        updateState({ openedId: effectiveEntityId });
    }, [linked, effectiveEntityId, updateState]);

    // Prune recentlyOpened when entities are deleted
    // Guard: only prune after entities have fully loaded to avoid wiping on reload
    useEffect(() => {
        if (!entitiesLoaded) return;
        if (!recentlyOpened || recentlyOpened.length === 0) return;
        const valid = recentlyOpened.filter((id) => entityById[id] && !entityById[id].deleted_at);
        if (valid.length !== recentlyOpened.length) {
            updateLayout(layoutIndex, { recentlyOpened: valid });
        }
    }, [entityById, entitiesLoaded, recentlyOpened, layoutIndex, updateLayout]);


    const selectEntity = useSelectEntity(STATIC_ARRAY, (ent) => {
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened ?? STATIC_ARRAY;

        const next = [ent?.id, ...recent.filter((id) => id !== ent?.id)].filter(Boolean);
        // filter next to ensure the entity is still valid (it might have been deleted since it was opened)
        const validNext = next.filter((id) => useEntitiesStore.getState().byId[id]);
        updateLayout(layoutIndex, { entityId: ent?.id, recentlyOpened: validNext });
    });
   

    const toggleLocked = useCallback(() => {
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const ws = workspace || "editor";
        const wsData = l?.[ws] || {};

        const next = {
            ...wsData,
            lockedId: wsData.lockedId ? null : entityId,
        };

        updateLayout(layoutIndex, { [ws]: next });
    }, [layoutIndex, updateLayout, workspace, entityId]);

    const isLocked = !!lockedId;

    const toggleLinked = useCallback(() => {
        const currentState = useStateStore.getState().state;
        const layouts = currentState?.layouts || STATIC_ARRAY;
        const currentlyLinked = !!layouts?.[layoutIndex]?.linked;

        const nextLayouts = layouts.map((layout, idx) => ({
            ...layout,
            linked: currentlyLinked ? false : idx === layoutIndex,
        }));

        updateState({ layouts: nextLayouts });
    }, [layoutIndex, updateState]);


    const layoutStyle = useMemo(() => ({
        flexGrow: 1, width: '100%', height: '100%', overflow: 'hidden', background: colors?.bg, position: 'relative'
    }), [colors?.bg]);


    const headerStyle = useMemo(() => ({flexShrink: 0, background: colors?.bg2, alignItems: 'center', height: 35, overflow: 'auto hidden', scrollbarWidth: 'none'}), [colors?.bg2]);
    const divider = useMemo(() => <div style={{borderLeft: `2px solid ${colors?.bg}`, height: '100%'}} />, [colors?.bg]);


    const selectWorkspace = useSelectWorkspace([], (ws) => {
        startTransition(() => updateLayout(layoutIndex, { workspace: ws }));
    });

    const toggleMaximize = useCallback(() => {
        const state = useStateStore.getState().state;
        const active = state?.activeLayouts ?? [0];
        const splits = state?.layoutSplits ?? {};
        const ui = state?.ui ?? {};

        const hasTopRight   = active.includes(1);
        const hasBottom     = active.includes(2) || active.includes(3);
        const hasBottomSplit = active.includes(2) && active.includes(3);

        // Only act if there are other visible panes to resize against
        const hasSiblings = (layoutIndex === 0 && (hasTopRight || hasBottom))
            || (layoutIndex === 1 && hasTopRight)
            || (layoutIndex === 2 && hasBottom)
            || (layoutIndex === 3 && hasBottom);
        if (!hasSiblings) return;

        // If we already maximized this index, restore
        if (ui.premaximizeIndex === layoutIndex && ui.premaximizeSplits) {
            updateState({
                layoutSplits: ui.premaximizeSplits,
                ui: { ...ui, premaximizeSplits: null, premaximizeIndex: null },
            });
            return;
        }

        // Save current splits and push flex values to near-100 for this pane
        const cur = {
            topRowPct:    typeof splits.topRowPct    === 'number' ? splits.topRowPct    : 60,
            bottomRowPct: typeof splits.bottomRowPct === 'number' ? splits.bottomRowPct : 60,
            topPct:       typeof splits.topPct       === 'number' ? splits.topPct       : 50,
        };

        const next = { ...cur };

        if (layoutIndex === 0) {
            if (hasTopRight) next.topRowPct = 95;
            if (hasBottom)   next.topPct    = 95;
        } else if (layoutIndex === 1) {
            if (hasTopRight) next.topRowPct = 5;
            if (hasBottom)   next.topPct    = 95;
        } else if (layoutIndex === 2) {
            if (hasBottom)       next.topPct       = 5;
            if (hasBottomSplit)  next.bottomRowPct = 95;
        } else if (layoutIndex === 3) {
            if (hasBottom)       next.topPct       = 5;
            if (hasBottomSplit)  next.bottomRowPct = 5;
        }

        updateState({
            layoutSplits: next,
            ui: { ...ui, premaximizeSplits: cur, premaximizeIndex: layoutIndex },
        });
    }, [layoutIndex, updateState]);

    const [headerDragOver, setHeaderDragOver] = useState(false);

    const getDraggedEntityId = useCallback((e) => {
        const raw = e?.dataTransfer?.getData?.(DRAG_MIME) || '';
        if (!raw.startsWith(ENTITY_DRAG_PREFIX)) return null;
        const entityId = raw.slice(ENTITY_DRAG_PREFIX.length);
        return entityId || null;
    }, []);


    return <Column style={layoutStyle}
        onDragEnter={e => {
            if (getDraggedEntityId(e)) setHeaderDragOver(true);
        }}
        onDragOver={e => {
            if (getDraggedEntityId(e)) e.preventDefault();
        }}
        onDragLeave={e => {
            if (!e.currentTarget.contains(e.relatedTarget)) setHeaderDragOver(false);
        }}
        onDrop={e => {
            setHeaderDragOver(false);
        }}
    >
        
        <Row
            style={headerStyle}
            onDragOver={e => {
                // Allow drop if dragging an entity
                if (getDraggedEntityId(e)) {
                    e.preventDefault();
                }
            }}
            onDrop={e => {
                const droppedId = getDraggedEntityId(e);
                if (droppedId) {
                    // Validate the entity exists and is not deleted before accepting the drop
                    const droppedEntity = useEntitiesStore.getState().byId[droppedId];
                    if (!droppedEntity || droppedEntity.deleted_at) return;

                    // Update recentlyOpened as in selectEntity
                    const l = useStateStore.getState().state?.layouts?.[layoutIndex];
                    const recent = l?.recentlyOpened ?? [];
                    const next = [droppedId, ...recent.filter((id) => id !== droppedId)].filter(Boolean);
                    const validNext = next.filter((id) => useEntitiesStore.getState().byId[id]);
                    updateLayout(layoutIndex, { entityId: droppedId, recentlyOpened: validNext });
                }
            }}
        >
            <div style={{display: 'contents', userSelect: 'none'}} onDoubleClick={toggleMaximize}>

            {iconMode === 'expanded' && <>  
                <Icon value='editor' iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true}  selected={workspace === 'editor'} onClick={() => startTransition(() => updateLayout(layoutIndex, { workspace: 'editor' }))} 
                    title='Editor Workspace' />
                <Icon value='calendar' iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true} selected={workspace === 'calendar'} onClick={() => startTransition(() => updateLayout(layoutIndex, { workspace: 'calendar' }))}
                    title='Calendar Workspace' />
                <Icon value='timeline' iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true}  selected={workspace === 'timeline'} onClick={() => startTransition(() => updateLayout(layoutIndex, { workspace: 'timeline' }))} 
                    title='Timeline Workspace' />
                <Icon value='cartography' iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true}  selected={workspace === 'cartography'} onClick={() => startTransition(() => updateLayout(layoutIndex, { workspace: 'cartography' }))} 
                    title='Cartography Workspace' />
                <Icon value='canvas' iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true}  selected={workspace === 'canvas'} onClick={() => startTransition(() => updateLayout(layoutIndex, { workspace: 'canvas' }))} 
                    title='Canvas Workspace' />
                <Icon value='network' iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true}  selected={workspace === 'network'} onClick={() => startTransition(() => updateLayout(layoutIndex, { workspace: 'network' }))} 
                    title='Network Workspace' />
                <Icon value='ai' iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true}  selected={workspace === 'ai'} onClick={() => startTransition(() => updateLayout(layoutIndex, { workspace: 'ai' }))} 
                    title='AI Workspace' />
            </>}

            {iconMode === 'condensed' && <>
                <Icon value={workspace} iconSize='1.4em' style={{padding: 5, height: 30}} hvBg={colors?.bg3} fillOnHover={true} selected={!!workspace} 
                    onClick={(e) => selectWorkspace(e, workspace)} />
            </>}

            {divider}
            <div style={{padding: '5px 10px', color: colors?.text, cursor: 'pointer'}}>{capitalize(workspace)}</div>

            </div>

            {viewers.length > 0 && <AvatarGroup viewers={viewers} workspace={workspace} colors={colors} />}

            <GSpacer />

            {divider}


            {!isLocked && <Icon value='link' iconSize='1.4em' style={{padding: 5, height: 30}} selected={linked} fillOnHover={true} hvBg={colors?.bg3} hvColor={colors?.blue}
                title='Link Workspace to Properties Panel' onClick={toggleLinked} />}
            
            <Icon value='locked' iconSize='1.4em' style={{padding: 5, height: 30}} selected={isLocked} fillOnHover={true} hvBg={colors?.bg3} 
                title={isLocked ? 'Unlock' : 'Lock Entity to Workspace'} onClick={toggleLocked} />
            
            {divider}

            {!isLocked && <>
                <Icon value='down' iconSize='1.4em' style={{gap: 5, padding: 5, height: 30}}
                    hvBg={colors?.bg3} title={isLocked ? 'Unlock to Select Recently Opened' : 'Recently Opened'} onClick={(e) => !isLocked && selectEntity(e, recentlyOpened, true)} />

                {divider}
            </>}

            <Icon value={entity && entity?.subtype} value2={entity ? entity?.type : 'search'} label={entity ? entity?.name : 'Select Entity'} 
                style={{padding: '5px 10px 5px 5px', height: 30}} iconSize='1.4em'
                hvBg={colors?.bg3} fillOnHover={true} onClick={isLocked ? ()=>{} : selectEntity} selected={!!entity} 
                title={isLocked ? 'Unlock to Select Entity' : 'Select Entity'} color={entity && getEntityColor(entity)} hvColor={entity && getEntityColor(entity)} 
                colorIconOnly={true}
                draggable={!!entity} data-entity-id={entity?.id}
                onDragStart={entity ? (e) => { e.dataTransfer.setData('text/plain', `entity:${entity.id}`); e.dataTransfer.effectAllowed = 'copyMove'; } : undefined} />

            

            {!isLocked && entity && <> 
                {divider}
                <Icon value='close' style={{gap: 5, padding: 5, height: 30}} iconSize='1.4em'
                    hvBg={colors?.bg3} color={colors?.red} title='Close Entity' onClick={() => updateLayout(layoutIndex, { entityId: null })} />
            </>}

            {/* (layoutIndex === 0 || layoutIndex === 2) && divider */}
        </Row>

        
        {headerDragOver && (
            <div style={{
                position: 'absolute', inset: 0, zIndex: 100,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: colors?.bg1 + 'cc',
                border: `2px dashed ${colors?.fg}`,
                borderRadius: 4,
                fontSize: '1.05em', opacity: 0.9, pointerEvents: 'none',
            }}>Drop entity to open</div>
        )}

        {showRecentlyOpened && recentlyOpened.length > 0 && <Row style={{ borderTop: `2px solid ${colors?.bg}`, flexShrink: 0, background: colors?.bg, overflow: 'auto hidden', scrollbarWidth: 'none', gap: 2, paddingBottom: 2, borderBottom: `1px solid ${colors?.bg2}` }}>
            {recentlyOpened.map((id) => entityById[id] && !entityById[id].deleted_at && <RecentlyOpenedEntity key={`recently-opened-${id}`} entityId={id} colors={colors} layoutIndex={layoutIndex} 
                updateLayout={updateLayout} recentlyOpened={recentlyOpened} isOpened={(lockedId || entityId) === id} />)}
        </Row>}




        
        {/* editor + network: no in-workspace entity drop — overlay stays visible when dragging over these */}
        <WorkspaceErrorBoundary colors={colors}>
        <Suspense fallback={<WorkspaceSkeleton colors={colors} />}>
            <HistoryProvider>
                {workspace === 'editor' && <EditorWorkspace colors={colors} layoutIndex={layoutIndex} resizeDeps={resizeDeps} entityId={lockedId || entityId} />}
            </HistoryProvider>

            {workspace === 'network' && <NetworkWorkspace colors={colors} layoutIndex={layoutIndex} resizeDeps={resizeDeps} entityId={lockedId || entityId} />}

            {/* workspaces with their own in-workspace entity drop logic — suppress the layout overlay while over them */}
            <div
                style={{ display: 'contents' }}
                onDragEnter={e => { e.stopPropagation(); setHeaderDragOver(false); }}
                onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setHeaderDragOver(true); }}
            >
                {workspace === 'calendar' && <CalendarWorkspace colors={colors} layoutIndex={layoutIndex} resizeDeps={resizeDeps} entityId={lockedId || entityId} />}
                {workspace === 'timeline' && <TimelineWorkspace colors={colors} layoutIndex={layoutIndex} resizeDeps={resizeDeps} entityId={lockedId || entityId} />}

                <HistoryProvider>
                    {workspace === 'cartography' && <CartographyWorkspace colors={colors} layoutIndex={layoutIndex} resizeDeps={resizeDeps} entityId={lockedId || entityId} />}
                </HistoryProvider>

                <HistoryProvider>
                    {workspace === 'canvas' && <CanvasWorkspace colors={colors} layoutIndex={layoutIndex} resizeDeps={resizeDeps} entityId={lockedId || entityId} />}
                </HistoryProvider>

                {workspace === 'ai' && <AIWorkspace colors={colors} layoutIndex={layoutIndex} resizeDeps={resizeDeps} />}
            </div>

        </Suspense>
        </WorkspaceErrorBoundary>
    </Column>
};











const RecentlyOpenedEntity = ({ isOpened, entityId, colors, layoutIndex, updateLayout, recentlyOpened }) => {
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    const getEntityColor = useGetEntityColor(colors);
    const [hover, setHover] = useState(false);

    const style = useMemo(() => {
        return {
            color: (isOpened || hover) ? getEntityColor(entity, colors?.text) : colors?.text_dark,
            padding: '2px 8px',
            cursor: 'pointer',
            background: hover ? colors?.bg3 : isOpened ? colors?.bg2 : colors?.bg1,
            gap: 5,
            fontSize: '0.9em',
            alignItems: 'center'
        };
    }, [hover, colors?.bg3, colors?.bg2, colors?.bg1, colors?.text, colors?.text_dark, getEntityColor, entity, isOpened]);

    const removeFromRecentlyOpened = (e) => {
        e.stopPropagation();
        // Implement the logic to remove the entity from recently opened
        updateLayout(layoutIndex, { recentlyOpened: recentlyOpened.filter((id) => id !== entityId) });
    };

    const onSelect = () => {
        // reorder and make this one first
        const next = [entityId, ...recentlyOpened.filter((id) => id !== entityId)].filter(Boolean);
        updateLayout(layoutIndex, { entityId, recentlyOpened: next });
    }

    return <Row className='transition' style={style} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onClick={onSelect}>
        <Icon value={hover ? 'close' : entity?.subtype || entity?.type} value2={entity?.type} hvColor={hover && colors?.red} selected={isOpened || hover} fillOnHover={true} 
            onClick={removeFromRecentlyOpened} />
        <div style={{whiteSpace: 'nowrap', marginRight: 5}}>{entity?.name}</div>
    </Row>
};


// ── Awareness avatars ─────────────────────────────────────────────────────────
const AVATAR_COLORS = ['#4f8ff7', '#e06c75', '#e5c07b', '#56b6c2', '#c678dd', '#98c379', '#d19a66', '#61afef'];

/** Single avatar circle — used inside AvatarGroup */
const AwarenessAvatar = ({ viewer, colors }) => {
    const member = useMember(viewer.userId);
    const displayName = member?.displayName || viewer.displayName || '';
    const email = member?.email || viewer.email || '';
    const photoURL = member?.photoURL || viewer.photoURL || '';
    const initial = (displayName || '?')[0].toUpperCase();
    const colorIdx = viewer.userId ? viewer.userId.charCodeAt(0) % AVATAR_COLORS.length : 0;
    const bg = AVATAR_COLORS[colorIdx];

    return (
        <div
            title={displayName || 'Anonymous'}
            style={{
                width: 22, height: 22, borderRadius: '50%',
                background: bg, color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.7em', fontWeight: 600,
                border: `2px solid ${colors?.bg2 || '#222'}`,
                overflow: 'hidden',
                flexShrink: 0,
                marginLeft: -4,
            }}
        >
            {photoURL
                ? <img src={photoURL} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} referrerPolicy="no-referrer" />
                : initial}
        </div>
    );
};

/**
 * Clickable group of stacked avatar circles.
 * Click opens a presence-menu showing who is in this workspace and what they have open.
 */
const AvatarGroup = ({ viewers, workspace, colors }) => {
    const openPresenceMenu = useCallback((e) => {
        e.stopPropagation();
        useMenuStore.getState().openRoot('presence-menu', {
            type: 'presence-menu',
            position: { x: e.clientX, y: e.clientY },
            workspace,
            excludeUid: null,
        });
    }, [workspace]);

    return (
        <Row
            style={{ alignItems: 'center', padding: '0 8px 0 10px', cursor: 'pointer' }}
            title="See who's online"
            onClick={openPresenceMenu}
        >
            {viewers.slice(0, 5).map((v) => (
                <AwarenessAvatar key={v.userId} viewer={v} colors={colors} />
            ))}
            {viewers.length > 5 && (
                <div style={{
                    width: 22, height: 22, borderRadius: '50%',
                    background: colors?.bg3, color: colors?.text2,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.65em', fontWeight: 700,
                    border: `2px solid ${colors?.bg2 || '#222'}`,
                    flexShrink: 0,
                    marginLeft: -4,
                }}>
                    +{viewers.length - 5}
                </div>
            )}
        </Row>
    );
};