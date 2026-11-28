import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSequenceStore } from "../stores/useSequenceStore";
import { useStateStore } from "../stores/useStateStore";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useRelationsStore } from "../stores/useRelationsStore";
import { useDocumentsStore } from "../stores/useDocumentsStore";
import { GSpacer, Icon } from "../common/dom";
import { SnapshotBuilderPanel } from "./SnapshotBuilderPanel";

/** Resolve a color value — hex passthrough or theme key lookup. */
function resolveColor(raw, colors, fallback = '#ff4444') {
    if (!raw) return fallback;
    if (raw.startsWith('#')) return raw;
    return colors?.[raw] ?? fallback;
}







export default function SequenceLayer({ colors }) {
    const sequence = useSequenceStore((s) => s.sequence);
    const stepIndex = useSequenceStore((s) => s.stepIndex);
    const sessionKey = useSequenceStore((s) => s.sessionKey);
    const next = useSequenceStore((s) => s.next);
    const prev = useSequenceStore((s) => s.prev);
    const reset = useSequenceStore((s) => s.reset);
    const updateStepInSequence = useSequenceStore((s) => s.updateStepInSequence);
    const linkedSequences = useSequenceStore((s) => s.linkedSequences);
    const ownerEntityId = useSequenceStore((s) => s.ownerEntityId);
    const sequenceName = useSequenceStore((s) => s.sequenceName);
    const fontFamily = useStateStore((s) => s.state?.ui?.fontFamily) || 'Rajdhani';

    const [dismissedIds, setDismissedIds] = useState(() => new Set());

    // Clear dismissed set on each new session (prepare() bumps sessionKey)
    useEffect(() => { setDismissedIds(new Set()); }, [sessionKey]);

    // Also clear dismissed when navigating steps
    useEffect(() => { setDismissedIds(new Set()); }, [stepIndex]);

    const onGotoSequence = useCallback(({ entityId, sectionId }) => {
        const { byId: entById } = useEntitiesStore.getState();
        const { byId: relById } = useRelationsStore.getState();
        const { byId: docById } = useDocumentsStore.getState();
        const item = entById[entityId] || relById[entityId] || docById[entityId];
        if (!item) return;
        const section = (item?.data?.sections || []).find(s => s.id === sectionId);
        if (!section?.items?.length) return;
        const linked = section?.linkedSequences?.length > 0 ? section.linkedSequences : null;
        const meta = { ownerEntityId: entityId, sequenceName: section?.name || null };
        const onUpdateStep = (stepId, patch) => {
            const { byId: ents } = useEntitiesStore.getState();
            const { byId: rels } = useRelationsStore.getState();
            const { byId: docs } = useDocumentsStore.getState();
            const liveItem = ents[entityId] || rels[entityId] || docs[entityId];
            if (!liveItem) return;
            const liveSections = liveItem.data?.sections || [];
            const secIdx = liveSections.findIndex(s => s.id === sectionId);
            if (secIdx === -1) return;
            const liveSection = liveSections[secIdx];
            const updatedItems = (liveSection?.items || []).map(s => s?.id === stepId ? { ...s, ...patch } : s);
            const updatedSections = [...liveSections];
            updatedSections[secIdx] = { ...liveSection, items: updatedItems };
            const updatedData = { data: { ...(liveItem.data || {}), sections: updatedSections } };
            if (ents[entityId]) useEntitiesStore.getState().update(entityId, updatedData);
            else if (rels[entityId]) useRelationsStore.getState().update(entityId, updatedData);
            else useDocumentsStore.getState().update(entityId, updatedData);
        };
        useSequenceStore.getState().prepare(section.items, onUpdateStep, linked, meta);
    }, []);

    const root = document.getElementById("sequence-root");
    if (!root || !sequence) return null;

    const step = sequence[stepIndex];
    if (!step) return null;

    const handleClear = (actionId) => {
        setDismissedIds(prev => new Set([...prev, actionId]));
    };

    return createPortal(
        <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', fontFamily }}>
            <style>{`@keyframes gwf-seq-pulse{0%,100%{transform:scale(1);opacity:0.9}50%{transform:scale(2.6);opacity:0}}`}</style>
            {(step.actions || []).filter(a => !dismissedIds.has(a.id)).map(action => (
                <ActionOverlay
                    key={action.id}
                    action={action}
                    colors={colors}
                    onClear={handleClear}
                    onMove={(actionId, x, y) => {
                        // Read fresh from store — avoids stale closure on step.actions after previous writes
                        const { sequence: seq, stepIndex: idx } = useSequenceStore.getState();
                        const currentStep = seq?.[idx];
                        if (!currentStep) return;
                        const updatedActions = (currentStep.actions || []).map(a => a.id === actionId ? { ...a, x, y } : a);
                        updateStepInSequence(currentStep.id, { actions: updatedActions });
                    }}
                    onPatch={(actionId, patch) => {
                        const { sequence: seq, stepIndex: idx } = useSequenceStore.getState();
                        const currentStep = seq?.[idx];
                        if (!currentStep) return;
                        const updatedActions = (currentStep.actions || []).map(a => a.id === actionId ? { ...a, ...patch } : a);
                        updateStepInSequence(currentStep.id, { actions: updatedActions });
                    }}
                    onResize={(actionId, w, h) => {
                        const { sequence: seq, stepIndex: idx } = useSequenceStore.getState();
                        const currentStep = seq?.[idx];
                        if (!currentStep) return;
                        const updatedActions = (currentStep.actions || []).map(a => a.id === actionId ? { ...a, w, h } : a);
                        updateStepInSequence(currentStep.id, { actions: updatedActions });
                    }}
                    onChangeAnchor={(actionId, anchor, x, y) => {
                        const { sequence: seq, stepIndex: idx } = useSequenceStore.getState();
                        const currentStep = seq?.[idx];
                        if (!currentStep) return;
                        const updatedActions = (currentStep.actions || []).map(a => a.id === actionId ? { ...a, anchor, x, y } : a);
                        updateStepInSequence(currentStep.id, { actions: updatedActions });
                    }}
                />
            ))}
            <SequenceCard
                key={step.id}
                step={step}
                stepIndex={stepIndex}
                total={sequence.length}
                colors={colors}
                onNext={next}
                onPrev={prev}
                onClose={reset}
                onMove={(stepId, x, y) => updateStepInSequence(stepId, { x, y })}
                onResize={(stepId, w, h) => updateStepInSequence(stepId, { w, h })}
                onSaveSnapshot={(stepId, snap) => updateStepInSequence(stepId, { stateSnapshot: snap })}
                onClearState={(stepId) => updateStepInSequence(stepId, { stateSnapshot: null })}
                linkedSequences={linkedSequences}
                onGotoSequence={onGotoSequence}
                ownerEntityId={ownerEntityId}
                sequenceName={sequenceName}
            />
        </div>,
        root
    );
}


function SequenceCard({ step, stepIndex, total, colors, onNext, onPrev, onClose, onMove, onResize, onSaveSnapshot, onClearState, linkedSequences, onGotoSequence, ownerEntityId, sequenceName }) {
    const dragState = useRef(null);
    const resizeState = useRef(null);
    const [pos, setPos] = useState({ x: step.x ?? 100, y: step.y ?? 100 });
    const [size, setSize] = useState({ w: step.w ?? 300, h: step.h ?? 200 });
    const [isDragging, setIsDragging] = useState(false);
    const [showLinkedCard, setShowLinkedCard] = useState(false);
    const [advancedOpen, setAdvancedOpen] = useState(false);
    const [showBuilder, setShowBuilder] = useState(false);

    // Reset end-card when step changes
    const prevStepIdRef = useRef(step.id);
    if (prevStepIdRef.current !== step.id) {
        prevStepIdRef.current = step.id;
        if (showLinkedCard) setShowLinkedCard(false);
    }

    const cardW = size.w;
    const cardH = size.h;

    // ── drag (move) ──────────────────────────────────────────────────
    const onMouseMove = useCallback((e) => {
        if (!dragState.current) return;
        const dx = e.clientX - dragState.current.startMouseX;
        const dy = e.clientY - dragState.current.startMouseY;
        setPos({ x: dragState.current.startPosX + dx, y: dragState.current.startPosY + dy });
    }, []);

    const onMouseUp = useCallback((e) => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        if (!dragState.current) return;
        const dx = e.clientX - dragState.current.startMouseX;
        const dy = e.clientY - dragState.current.startMouseY;
        const finalX = dragState.current.startPosX + dx;
        const finalY = dragState.current.startPosY + dy;
        setPos({ x: finalX, y: finalY });
        setIsDragging(false);
        onMove(step.id, finalX, finalY);
        dragState.current = null;
    }, [step.id, onMove, onMouseMove]);

    const onMouseDown = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        dragState.current = {
            startMouseX: e.clientX,
            startMouseY: e.clientY,
            startPosX: pos.x,
            startPosY: pos.y,
        };
        setIsDragging(true);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    }, [pos, onMouseMove, onMouseUp]);

    // ── resize ───────────────────────────────────────────────────────
    const onResizeMove = useCallback((e) => {
        if (!resizeState.current) return;
        const dw = e.clientX - resizeState.current.startMouseX;
        const dh = e.clientY - resizeState.current.startMouseY;
        setSize({
            w: Math.max(200, resizeState.current.startW + dw),
            h: Math.max(120, resizeState.current.startH + dh),
        });
    }, []);

    const onResizeUp = useCallback((e) => {
        window.removeEventListener('mousemove', onResizeMove);
        window.removeEventListener('mouseup', onResizeUp);
        if (!resizeState.current) return;
        const dw = e.clientX - resizeState.current.startMouseX;
        const dh = e.clientY - resizeState.current.startMouseY;
        const finalW = Math.max(200, resizeState.current.startW + dw);
        const finalH = Math.max(120, resizeState.current.startH + dh);
        setSize({ w: finalW, h: finalH });
        onResize(step.id, finalW, finalH);
        resizeState.current = null;
    }, [step.id, onResize, onResizeMove]);

    const onResizeDown = useCallback((e) => {
        e.stopPropagation();
        e.preventDefault();
        resizeState.current = {
            startMouseX: e.clientX,
            startMouseY: e.clientY,
            startW: size.w,
            startH: size.h,
        };
        window.addEventListener('mousemove', onResizeMove);
        window.addEventListener('mouseup', onResizeUp);
    }, [size, onResizeMove, onResizeUp]);

    const c = colors || {};

    // Resolve owner entity name for the header
    const ownerName = useCallback(() => {
        if (!ownerEntityId) return null;
        const { byId: entById } = useEntitiesStore.getState();
        const { byId: relById } = useRelationsStore.getState();
        const { byId: docById } = useDocumentsStore.getState();
        const item = entById[ownerEntityId] || relById[ownerEntityId] || docById[ownerEntityId];
        return item?.name || item?.title || item?.data?.name || item?.data?.title || null;
    }, [ownerEntityId]);

    const [resolvedOwnerName, setResolvedOwnerName] = useState(() => {
        if (!ownerEntityId) return null;
        const { byId: entById } = useEntitiesStore.getState();
        const { byId: relById } = useRelationsStore.getState();
        const { byId: docById } = useDocumentsStore.getState();
        const item = entById[ownerEntityId] || relById[ownerEntityId] || docById[ownerEntityId];
        return item?.name || item?.title || item?.data?.name || item?.data?.title || null;
    });

    useEffect(() => {
        setResolvedOwnerName(ownerName());
    }, [ownerEntityId, ownerName]);

    const openStepEntity = useCallback(() => {
        if (!ownerEntityId) return;
        useStateStore.getState().update({ openedId: ownerEntityId });
    }, [ownerEntityId]);




    return (
        <div
            onClick={(e) => e.stopPropagation()}
            style={{
                position: 'absolute',
                left: pos.x,
                top: pos.y,
                width: cardW,
                height: cardH,
                minWidth: 200,
                minHeight: 120,
                borderRadius: 8,
                overflow: 'hidden',
                boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                display: 'flex',
                flexDirection: 'column',
                background: c.bg1,
                border: `1px solid ${c.bg3}`,
                userSelect: 'none',
                fontFamily: 'inherit',
                pointerEvents: 'all',
                zIndex: 100
            }}
        >
            {/* Drag handle / title bar */}
            <div
                onMouseDown={onMouseDown}
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: '6px 8px',
                    background: c.bg3,
                    cursor: isDragging ? 'grabbing' : 'grab',
                    gap: 8,
                }}
            >
                <Icon value='move' />
                <div style={{ flexGrow: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                    {(resolvedOwnerName || sequenceName) && (
                        <span style={{ fontSize: '0.65em', color: c.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.2 }}>
                            {[resolvedOwnerName, sequenceName].filter(Boolean).join(' › ')}
                        </span>
                    )}
                    <span style={{ fontWeight: 700, fontSize: '0.9em', color: c.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {step.title || `Step ${stepIndex + 1}`}
                    </span>
                </div>

                <GSpacer />

                <Icon value='info' onClick={openStepEntity} />
                <span style={{ fontSize: '0.75em', color: c.text_dark, flexShrink: 0 }}>
                    {stepIndex + 1} / {total}
                </span>
                <Icon value='close' size='1em' hvColor={c.text} hvBg={c.bg} onClick={onClose} style={{ padding: 2, borderRadius: 3, flexShrink: 0 }} />
            </div>

            {/* Content — hidden when showing the end card */}
            {!showLinkedCard && (
                <div style={{ flexGrow: 1, padding: '12px 14px', color: c.text, fontSize: '0.9em', lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowY: 'auto' }}>
                    {step.content || ''}
                </div>
            )}

            {/* End card — linked sequences, shown in place of content when on last step and user hits Next */}
            {showLinkedCard && (
                <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '18px 14px', gap: 10, overflowY: 'auto' }}>
                    <span style={{ fontSize: '0.75em', color: c.text_dark, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>Where to next?</span>
                    {linkedSequences?.map(link => (
                        <button
                            key={link.sectionId}
                            onClick={() => { onGotoSequence?.(link); setShowLinkedCard(false); }}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 8,
                                width: '100%',
                                background: c.bg3,
                                border: `1px solid ${c.bg3}`,
                                borderRadius: 6,
                                color: c.text,
                                fontSize: '0.9em',
                                padding: '8px 12px',
                                cursor: 'pointer',
                                fontFamily: 'inherit',
                                textAlign: 'center',
                            }}
                        >
                            <Icon value='sequence' size='1em' color={c.violet} />
                            {link.label || 'Go to sequence'}
                        </button>
                    ))}
                    <button
                        onClick={onClose}
                        style={{
                            marginTop: 4,
                            background: 'none',
                            border: 'none',
                            color: c.text_dark,
                            fontSize: '0.8em',
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            padding: '4px 8px',
                        }}
                    >
                        Close
                    </button>
                </div>
            )}

            {/* Nav footer */}
            {!showLinkedCard && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderTop: `1px solid ${c.bg3}`, flexShrink: 0 }}>
                    <NavBtn
                        icon="arrow_back"
                        label="Previous"
                        disabled={stepIndex === 0}
                        colors={c}
                        onClick={onPrev}
                    />
                    <NavBtn
                        icon="arrow_forward"
                        label={stepIndex >= total - 1 && linkedSequences?.length > 0 ? 'Finish' : 'Next'}
                        disabled={stepIndex >= total - 1 && !(linkedSequences?.length > 0)}
                        colors={c}
                        onClick={stepIndex >= total - 1 && linkedSequences?.length > 0 ? () => setShowLinkedCard(true) : onNext}
                        reverse
                    />
                </div>
            )}

            {/* End-card nav footer — just a Back */}
            {showLinkedCard && (
                <div style={{ display: 'flex', alignItems: 'center', padding: '8px 10px', borderTop: `1px solid ${c.bg3}`, flexShrink: 0 }}>
                    <NavBtn
                        icon="arrow_back"
                        label="Back"
                        colors={c}
                        onClick={() => setShowLinkedCard(false)}
                    />
                </div>
            )}

            {/* Advanced — collapsible, contains state snapshot controls */}
            {!showLinkedCard && (
                <div style={{ borderTop: `1px solid ${c.bg3}`, flexShrink: 0, background: c.bg }}>
                    {/* Toggle row */}
                    <div
                        onClick={() => setAdvancedOpen(o => !o)}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', cursor: 'pointer', userSelect: 'none' }}
                    >
                        <Icon value={advancedOpen ? 'up' : 'down'} size='0.75em' color={c.text_dark} />
                        <span style={{ fontSize: '0.7em', color: c.text_dark, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Advanced</span>
                    </div>

                    {/* State snapshot row */}
                    {advancedOpen && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px 6px', borderTop: `1px solid ${c.bg3}` }}>
                            <Icon
                                value='check'
                                size='0.9em'
                                style={{ opacity: step.stateSnapshot ? 1 : 0, flexShrink: 0 }}
                                color={c.green}
                            />
                            <span style={{ flexGrow: 1, fontSize: '0.75em', color: c.text_dark }}>
                                {step.stateSnapshot ? 'State saved' : 'No state saved'}
                            </span>
                            <Icon
                                icon='photo_camera'
                                size='0.95em'
                                title={step.stateSnapshot ? 'Edit snapshot properties' : 'Choose state to snapshot'}
                                colored={step.stateSnapshot ? c.green : undefined}
                                hvBg={c.bg3}
                                style={{ padding: '3px 5px', borderRadius: 4, flexShrink: 0 }}
                                onClick={() => setShowBuilder(true)}
                            />
                            {step.stateSnapshot && (
                                <Icon
                                    value='delete'
                                    size='0.95em'
                                    title='Clear state snapshot'
                                    hvColor={c.red}
                                    hvBg={c.bg3}
                                    style={{ padding: '3px 5px', borderRadius: 4, flexShrink: 0 }}
                                    onClick={() => onClearState(step.id)}
                                />
                            )}
                        </div>
                    )}
                    {showBuilder && (
                        <SnapshotBuilderPanel
                            step={step}
                            colors={colors}
                            onClose={() => setShowBuilder(false)}
                            onSave={(snap) => { onSaveSnapshot(step.id, snap); setShowBuilder(false); }}
                        />
                    )}
                </div>
            )}

            {/* Resize handle */}
            <div
                onMouseDown={onResizeDown}
                style={{
                    position: 'absolute',
                    bottom: 0,
                    right: 0,
                    width: 14,
                    height: 14,
                    cursor: 'nwse-resize',
                    background: `linear-gradient(135deg, transparent 50%, ${c.bg3} 50%)`,
                    borderBottomRightRadius: 8,
                }}
            />
        </div>
    );
}


function NavBtn({ icon, label, disabled, colors: c, onClick, reverse }) {
    return (
        <button
            onClick={disabled ? undefined : onClick}
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: 'none',
                border: 'none',
                cursor: disabled ? 'not-allowed' : 'pointer',
                color: disabled ? c.text_dark : c.text,
                opacity: disabled ? 0.4 : 1,
                padding: '4px 8px',
                borderRadius: 4,
                fontSize: '0.85em',
                fontFamily: 'inherit',
                flexDirection: reverse ? 'row-reverse' : 'row',
            }}
        >
            <Icon icon={icon} size='1.1em' color={disabled ? c.text_dark : c.text} />
            {label}
        </button>
    );
}


// Anchor cycle order and display glyphs
const ANCHOR_CYCLE = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
const ANCHOR_GLYPH = { 'top-left': '↖', 'top-right': '↗', 'bottom-right': '↘', 'bottom-left': '↙' };

/**
 * Given the current anchor, pos, and element size, return the absolute
 * top-left pixel position within the container.
 */
function anchorToAbsolute(anchor, x, y, elemW, elemH, containerW, containerH) {
    const absLeft = anchor.includes('right')  ? containerW - x - elemW : x;
    const absTop  = anchor.includes('bottom') ? containerH - y - elemH : y;
    return { absLeft, absTop };
}

/**
 * Given an absolute top-left position and the new anchor, return the
 * (x, y) values to store for use with that anchor.
 */
function absoluteToAnchor(anchor, absLeft, absTop, elemW, elemH, containerW, containerH) {
    const x = anchor.includes('right')  ? containerW - absLeft - elemW : absLeft;
    const y = anchor.includes('bottom') ? containerH - absTop  - elemH : absTop;
    return { x, y };
}

function ActionOverlay({ action, onMove, onResize, onClear, onChangeAnchor, onPatch, colors }) {
    const dragState = useRef(null);
    const resizeState = useRef(null);
    const elemRef = useRef(null);
    const anchor = action.anchor || 'top-left';
    const [pos, setPos] = useState({ x: action.x ?? 200, y: action.y ?? 200 });
    const [size, setSize] = useState({ w: action.w ?? 120, h: action.h ?? 80 });

    // ── helpers ──────────────────────────────────────────────────────
    const getContainerSize = useCallback(() => {
        const root = document.getElementById('sequence-root');
        if (!root) return { w: window.innerWidth, h: window.innerHeight };
        const r = root.getBoundingClientRect();
        return { w: r.width, h: r.height };
    }, []);

    const getElemSize = useCallback(() => {
        if (!elemRef.current) return { w: size.w, h: size.h };
        const r = elemRef.current.getBoundingClientRect();
        return { w: r.width, h: r.height };
    }, [size]);

    // ── drag sign: right anchor inverts X, bottom anchor inverts Y ───
    const signX = anchor.includes('right')  ? -1 : 1;
    const signY = anchor.includes('bottom') ? -1 : 1;

    const onMouseMove = useCallback((e) => {
        if (!dragState.current) return;
        const dx = (e.clientX - dragState.current.startMouseX) * dragState.current.signX;
        const dy = (e.clientY - dragState.current.startMouseY) * dragState.current.signY;
        if (!dragState.current.hasMoved && Math.sqrt(dx * dx + dy * dy) < 6) return;
        dragState.current.hasMoved = true;
        setPos({ x: dragState.current.startX + dx, y: dragState.current.startY + dy });
    }, []);

    const onMouseUp = useCallback((e) => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        if (!dragState.current) return;
        const wasDrag = dragState.current.hasMoved;
        const dx = (e.clientX - dragState.current.startMouseX) * dragState.current.signX;
        const dy = (e.clientY - dragState.current.startMouseY) * dragState.current.signY;
        const finalX = dragState.current.startX + dx;
        const finalY = dragState.current.startY + dy;
        const clickX = dragState.current.startMouseX;
        const clickY = dragState.current.startMouseY;
        dragState.current = null;
        if (!wasDrag) {
            onClear?.(action.id);
            requestAnimationFrame(() => {
                const target = document.elementFromPoint(clickX, clickY);
                if (!target) return;
                const opts = { bubbles: true, cancelable: true, clientX: clickX, clientY: clickY };
                target.dispatchEvent(new MouseEvent('mousedown', opts));
                target.dispatchEvent(new MouseEvent('mouseup',   opts));
                target.dispatchEvent(new MouseEvent('click',     opts));
            });
            return;
        }
        setPos({ x: finalX, y: finalY });
        onMove(action.id, finalX, finalY);
    }, [action.id, onMove, onClear, onMouseMove]);

    const onMouseDown = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        dragState.current = { startMouseX: e.clientX, startMouseY: e.clientY, startX: pos.x, startY: pos.y, signX, signY };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    }, [pos, signX, signY, onMouseMove, onMouseUp]);

    // ── anchor cycling ───────────────────────────────────────────────
    const cycleAnchor = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        const nextAnchor = ANCHOR_CYCLE[(ANCHOR_CYCLE.indexOf(anchor) + 1) % ANCHOR_CYCLE.length];
        const { w: containerW, h: containerH } = getContainerSize();
        const { w: elemW, h: elemH } = getElemSize();
        const { absLeft, absTop } = anchorToAbsolute(anchor, pos.x, pos.y, elemW, elemH, containerW, containerH);
        const { x: newX, y: newY } = absoluteToAnchor(nextAnchor, absLeft, absTop, elemW, elemH, containerW, containerH);
        setPos({ x: newX, y: newY });
        onChangeAnchor?.(action.id, nextAnchor, newX, newY);
    }, [anchor, pos, action.id, getContainerSize, getElemSize, onChangeAnchor]);

    // ── resize (highlight only) ──────────────────────────────────────
    const onResizeMove = useCallback((e) => {
        if (!resizeState.current) return;
        const dw = e.clientX - resizeState.current.startMouseX;
        const dh = e.clientY - resizeState.current.startMouseY;
        setSize({
            w: Math.max(20, resizeState.current.startW + dw),
            h: Math.max(20, resizeState.current.startH + dh),
        });
    }, []);

    const onResizeUp = useCallback((e) => {
        window.removeEventListener('mousemove', onResizeMove);
        window.removeEventListener('mouseup', onResizeUp);
        if (!resizeState.current) return;
        const dw = e.clientX - resizeState.current.startMouseX;
        const dh = e.clientY - resizeState.current.startMouseY;
        const finalW = Math.max(20, resizeState.current.startW + dw);
        const finalH = Math.max(20, resizeState.current.startH + dh);
        setSize({ w: finalW, h: finalH });
        onResize?.(action.id, finalW, finalH);
        resizeState.current = null;
    }, [action.id, onResize, onResizeMove]);

    const onResizeDown = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        resizeState.current = { startMouseX: e.clientX, startMouseY: e.clientY, startW: size.w, startH: size.h };
        window.addEventListener('mousemove', onResizeMove);
        window.addEventListener('mouseup', onResizeUp);
    }, [size, onResizeMove, onResizeUp]);

    // ── build position style from anchor ────────────────────────────
    const positionStyle = {
        position: 'absolute',
        ...(anchor.includes('left')   ? { left:   pos.x } : { right:  pos.x }),
        ...(anchor.includes('top')    ? { top:    pos.y } : { bottom: pos.y }),
    };

    // Small anchor-toggle button rendered inside every action type
    const anchorBtn = (
        <div
            onMouseDown={(e) => e.stopPropagation()}
            onClick={cycleAnchor}
            title={`Anchor: ${anchor} — click to cycle`}
            style={{
                position: 'absolute',
                top: 2,
                right: 2,
                width: 16,
                height: 16,
                borderRadius: 3,
                background: 'rgba(0,0,0,0.55)',
                color: '#fff',
                fontSize: 10,
                lineHeight: '16px',
                textAlign: 'center',
                cursor: 'pointer',
                pointerEvents: 'all',
                userSelect: 'none',
                zIndex: 1,
            }}
        >
            {ANCHOR_GLYPH[anchor] ?? '⊞'}
        </div>
    );

    const color = resolveColor(action.color, colors, '#ff4444');
    const w = size.w;
    const h = size.h;

    if (action.type === 'highlight') {
        return (
            <div
                ref={elemRef}
                onMouseDown={onMouseDown}
                title={action.name ? `${action.name} — drag to reposition` : 'Drag to reposition'}
                style={{
                    ...positionStyle,
                    width: w,
                    height: h,
                    border: `2px solid ${color}`,
                    borderRadius: 4,
                    boxShadow: `0 0 0 1px rgba(0,0,0,0.3), 0 0 14px ${color}55`,
                    cursor: 'pointer',
                    pointerEvents: 'all',
                    boxSizing: 'border-box',
                }}
            >
                {/* Resize handle — bottom-right corner */}
                <div
                    onMouseDown={onResizeDown}
                    style={{
                        position: 'absolute',
                        bottom: 0,
                        right: 0,
                        width: 12,
                        height: 12,
                        cursor: 'nwse-resize',
                        background: `linear-gradient(135deg, transparent 50%, ${color} 50%)`,
                        borderBottomRightRadius: 3,
                    }}
                />
            </div>
        );
    }

    if (action.type === 'pulse') {
        return (
            <div
                ref={elemRef}
                onMouseDown={onMouseDown}
                title={action.name ? `${action.name} — drag to reposition` : 'Drag to reposition'}
                style={{
                    ...positionStyle,
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    background: color,
                    pointerEvents: 'all',
                    cursor: 'pointer',
                    animation: 'gwf-seq-pulse 1.4s ease-in-out infinite',
                    boxShadow: `0 0 10px ${color}`,
                    transform: 'translate(-50%, -50%)',
                }}
            />
        );
    }

    return null;
}