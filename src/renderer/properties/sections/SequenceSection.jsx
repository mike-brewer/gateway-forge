import { memo, useCallback, useMemo, useState, useEffect, useRef } from "react";
import { SectionWrapper } from "./SectionWrapper";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { ID } from "../../utils/helpers";
import { Input, ColorInput } from "../../common/input";
import { useMenuStore } from "../../stores/useMenuStore";
import { useSequenceStore } from "../../stores/useSequenceStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { SnapshotBuilderPanel } from "../../sequence/SnapshotBuilderPanel";




export const SequenceSection = memo(function SequenceSection({ section, colors, deleteSection, updateSection, onReorder, entityId }) {

    const items = useMemo(() => section?.items || [], [section?.items]);
    const [selectedStepId, setSelectedStepId] = useState(null);

    const toggleStep = useCallback((stepId) => {
        setSelectedStepId(prev => prev === stepId ? null : stepId);
    }, []);

    const addStep = useCallback(() => {
        const newStep = {
            id: `step-${ID()}`,
            title: '',
            content: '',
            x: 100,
            y: 100,
            w: 300,
            h: 200,
            actions: [],
            stateSnapshot: null,
        };

        const nextItems = [...(section?.items || []), newStep];
        updateSection(section?.id, { items: nextItems });
        // keep the active sequence in sync if it's currently playing
        useSequenceStore.getState().appendStepToSequence(newStep);
    }, [section?.id, section?.items, updateSection]);

    // Always-current ref for section.items so rapid write-backs (e.g. card edit then snapshot)
    // never read stale item data before React has re-rendered with the latest prop.
    const sectionItemsRef = useRef(section?.items || []);
    useEffect(() => { sectionItemsRef.current = section?.items || []; }, [section?.items]);

    const updateStep = useCallback((stepId, patch) => {
        // Read items from the live ref, not the closed-over prop value
        const nextItems = sectionItemsRef.current.map(item => item?.id === stepId ? { ...item, ...patch } : item);
        // Also update the ref immediately so back-to-back calls within the same render cycle
        // each see the result of the previous write.
        sectionItemsRef.current = nextItems;
        updateSection(section?.id, { items: nextItems });
        // keep the active sequence in sync if it's currently playing
        useSequenceStore.getState().patchSequenceStep(stepId, patch);
    }, [section?.id, updateSection]);

    // Always-current ref so the store's write-back never holds a stale closure
    const updateStepRef = useRef(updateStep);
    useEffect(() => { updateStepRef.current = updateStep; }, [updateStep]);

    const deleteStep = useCallback((stepId) => {
        const nextItems = (section?.items || []).filter(item => item?.id !== stepId);
        updateSection(section?.id, { items: nextItems });
        useSequenceStore.getState().removeStepFromSequence(stepId);
    }, [section?.id, section?.items, updateSection]);

    const moveStep = useCallback((stepId, direction) => {
        const nextItems = [...(section?.items || [])];
        const index = nextItems.findIndex(item => item?.id === stepId);
        if (index === -1) return;

        if (direction === 'up' && index > 0) {
            [nextItems[index - 1], nextItems[index]] = [nextItems[index], nextItems[index - 1]];
        } else if (direction === 'down' && index < nextItems.length - 1) {
            [nextItems[index], nextItems[index + 1]] = [nextItems[index + 1], nextItems[index]];
        }

        updateSection(section?.id, { items: nextItems });
        useSequenceStore.getState().syncSequenceSteps(nextItems);
    }, [section?.id, section?.items, updateSection]);




    const openOptions = useCallback((e, step, isFirst, isLast) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

     

        const moveOptions = [
            ...(!isFirst ? [{ label: 'Move Up', icon: 'up', action: () => { moveStep(step?.id, 'up'); closeMenu('custom-menu'); } }] : []),
            ...(!isLast ? [{ label: 'Move Down', icon: 'down', action: () => { moveStep(step?.id, 'down'); closeMenu('custom-menu'); } }] : []),
        ];

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            sections: [
                ...(moveOptions.length > 0 ? [{ bottomBorder: true, options: moveOptions }] : []),
                { options: [
                    {
                        label: 'Delete Step',
                        icon: 'delete',
                        action: () => {
                            deleteStep(step?.id);
                            closeMenu('custom-menu');
                        },
                        color: colors?.red,
                    }
                ]}
            ]
        });
    }, [colors?.red, deleteStep, moveStep, updateStep]);


   
    const prepareSequence = useCallback(() => {
        if (!items || items.length === 0) return;
        const linked = section?.linkedSequences?.length > 0 ? section.linkedSequences : null;
        const meta = { ownerEntityId: entityId ?? null, sequenceName: section?.name || null };
        useSequenceStore.getState().prepare(items, (stepId, patch) => updateStepRef.current(stepId, patch), linked, meta);
    }, [items, section?.linkedSequences, entityId, section?.name]);

    // ── Linked sequences ("go here next") ─────────────────────────────
    const linkedSequences = useMemo(() => section?.linkedSequences || [], [section?.linkedSequences]);

    const addLinkedSequence = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        e.stopPropagation();

        // Gather all sequence sections across all items
        const { byId: entById, allIds: entIds } = useEntitiesStore.getState();
        const { byId: relById, allIds: relIds } = useRelationsStore.getState();
        const { byId: docById, allIds: docIds } = useDocumentsStore.getState();
        const allItems = [
            ...entIds.map(id => entById[id]),
            ...relIds.map(id => relById[id]),
            ...docIds.map(id => docById[id]),
        ].filter(Boolean);

        const options = [];
        allItems.forEach(item => {
            (item?.data?.sections || []).filter(s => s.type === 'sequence').forEach(sec => {
                if (sec.id === section?.id) return; // skip self
                if (linkedSequences.some(l => l.sectionId === sec.id)) return; // skip already linked
                const itemName = item?.data?.name || item?.data?.title || item?.title || item?.name || 'Untitled';
                const secName = sec?.title || sec?.name || 'Sequence';
                options.push({
                    label: `${itemName} — ${secName}`,
                    value: { entityId: item.id, sectionId: sec.id, label: `${itemName} — ${secName}` },
                });
            });
        });

        openMenu('custom-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: options.length > 0
                ? options
                : [{ label: 'No other sequences found', disabled: true }],
            onSelect: (item) => {
                if (!item?.value) return;
                const next = [...linkedSequences, item.value];
                updateSection(section?.id, { linkedSequences: next });
                // keep live store in sync if this sequence is currently playing
                const store = useSequenceStore.getState();
                if (store.sequence) store.prepare(store.sequence, store.onUpdateStep, next);
            },
        });
    }, [section?.id, linkedSequences, updateSection]);

    const removeLinkedSequence = useCallback((sectionId) => {
        const next = linkedSequences.filter(l => l.sectionId !== sectionId);
        updateSection(section?.id, { linkedSequences: next });
        const store = useSequenceStore.getState();
        if (store.sequence) store.prepare(store.sequence, store.onUpdateStep, next.length > 0 ? next : null);
    }, [section?.id, linkedSequences, updateSection]);


    return <SectionWrapper
        section={section}
        colors={colors}
        deleteSection={deleteSection}
        updateSection={updateSection}
        onReorder={onReorder}
        options={<>
            <Icon value='play' onClick={prepareSequence} size='1.1em' />
            <Icon value='add' onClick={addStep} size='1.1em' />
        </>}>


        <Column style={{ margin: 10, padding: 0, borderRadius: 5, overflow: 'hidden auto', gap: 2, fontSize: '0.9em', maxHeight: 300 }}>
            {items.map((step, index) => {
                const allIndex = items.findIndex(item => item?.id === step?.id);
                const isFirst = allIndex === 0;
                const isLast = allIndex === items.length - 1;
                return <StepItem
                    key={step?.id || `step-${index}`}
                    step={step}
                    stepIndex={index}
                    colors={colors}
                    updateStep={updateStep}
                    openOptions={openOptions}
                    isFirst={isFirst}
                    isLast={isLast}
                    selected={selectedStepId === step?.id}
                    onSelect={toggleStep}
                />;
            })}
        </Column>

        {/* Linked sequences — "go here next" */}
        <Column style={{ margin: '0 10px 10px', gap: 2 }}>
            <Row style={{ alignItems: 'center', paddingBottom: 3 }}>
                <span style={{ color: colors?.text_dark, fontSize: '0.75em', flexGrow: 1 }}>Linked Sequences</span>
                <Icon value='add' size='0.95em' hvColor={colors?.text} hvBg={colors?.bg3} style={{ padding: 3, borderRadius: 3 }} title='Link another sequence' onClick={addLinkedSequence} />
            </Row>
            {linkedSequences.length === 0 && (
                <span style={{ color: colors?.text_dark, fontSize: '0.75em', padding: '2px 4px', opacity: 0.6 }}>None — add sequences to jump to</span>
            )}
            {linkedSequences.map(link => (
                <Row key={link.sectionId} style={{ alignItems: 'center', background: colors?.bg2, borderRadius: 4, padding: '3px 6px', gap: 4 }}>
                    <Icon value='sequence' size='0.85em' colored={colors?.violet} style={{ flexShrink: 0 }} />
                    <span style={{ flexGrow: 1, fontSize: '0.8em', color: colors?.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {link.label || 'Linked Sequence'}
                    </span>
                    <Icon value='delete' size='0.85em' hvColor={colors?.red} hvBg={colors?.bg3} style={{ padding: 3, borderRadius: 3, flexShrink: 0 }} title='Remove link' onClick={() => removeLinkedSequence(link.sectionId)} />
                </Row>
            ))}
        </Column>
    </SectionWrapper>
});




const StepTextArea = memo(function StepTextArea({ value, placeholder, onBlur, colors }) {
    const [val, setVal] = useState(value || '');
    const latestVal = useRef(val);

    useEffect(() => { setVal(value ?? ''); latestVal.current = value ?? ''; }, [value]);

    const handleChange = useCallback((e) => {
        latestVal.current = e.target.value;
        setVal(e.target.value);
    }, []);

    return <textarea
        value={val}
        placeholder={placeholder}
        onChange={handleChange}
        onBlur={() => onBlur?.(latestVal.current)}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        rows={2}
        style={{
            flexGrow: 1,
            width: '100%',
            border: 'none',
            background: 'inherit',
            color: colors?.text_dark,
            fontSize: '0.85em',
            padding: '5px 10px',
            resize: 'vertical',
            outline: 'none',
            fontFamily: 'inherit',
            lineHeight: 1.5,
            boxSizing: 'border-box',
        }}
    />;
});


const StepItem = memo(function StepItem({ step, stepIndex, colors, updateStep, openOptions, isFirst, isLast, selected, onSelect }) {
    const [hover, setHover] = useState(false);
    const [showBuilder, setShowBuilder] = useState(false);

    const addAction = useCallback((type) => {
        const defaults = {
            highlight: { x: 200, y: 200, w: 120, h: 80, color: '#ff4444' },
            pulse:     { x: 250, y: 250, color: '#44cc88' },
        }[type] || {};
        const newAction = { id: `action-${ID()}`, type, ...defaults };
        const nextActions = [...(step?.actions || []), newAction];
        updateStep(step?.id, { actions: nextActions });
    }, [step?.id, step?.actions, updateStep]);

    const deleteAction = useCallback((actionId) => {
        const nextActions = (step?.actions || []).filter(a => a?.id !== actionId);
        updateStep(step?.id, { actions: nextActions });
    }, [step?.id, step?.actions, updateStep]);

    const updateAction = useCallback((actionId, patch) => {
        const nextActions = (step?.actions || []).map(a => a?.id === actionId ? { ...a, ...patch } : a);
        updateStep(step?.id, { actions: nextActions });
    }, [step?.id, step?.actions, updateStep]);


    const openAddActionMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: 'Highlight Box', action: () => { addAction('highlight'); closeMenu('custom-menu'); } },
                { label: 'Pulse Dot',     action: () => { addAction('pulse');     closeMenu('custom-menu'); } },
            ]}],
        });
    }, [addAction]);



    return <Column style={{ overflow: 'hidden', background: colors?.bg2, flexShrink: 0 }}>
        {/* Primary row — matches tasks section style */}
        <Row
            style={{ alignItems: 'center', fontSize: '0.9em', cursor: 'pointer', background: selected ? colors?.bg3 : 'inherit' }}
            onClick={() => onSelect(step?.id)}
        >
            {/* Left accent: step number */}
            <div className='transition' style={{
                width: 22,
                alignSelf: 'stretch',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                fontSize: '0.75em',
                background: hover ? colors?.bg3 : 'transparent',
                color: selected ? colors?.text : colors?.text_dark,
                fontWeight: 600,
            }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} title={`Step ${stepIndex + 1}`}>
                {stepIndex + 1}
            </div>

            <Input
                value={step?.title || ''}
                placeholder='Step title'
                onBlur={(title) => updateStep(step?.id, { title })}
                style={{ border: 'none', background: 'inherit', flexGrow: 1, color: colors?.text }}
            />

            <GSpacer />

            <Icon
                value='options'
                size='1.1em'
                fillOnHover={true}
                hvColor={colors?.text}
                style={{ padding: 5 }}
                hvBg={colors?.bg3}
                onClick={(e) => openOptions(e, step, isFirst, isLast)}
            />
        </Row>

        {/* Secondary: content — only when selected */}
        {selected && <Row style={{ borderTop: `1px solid ${colors?.bg3}`, }}>
            <StepTextArea
                value={step?.content || ''}
                placeholder='Description'
                onBlur={(content) => updateStep(step?.id, { content })}
                colors={colors}
            />
        </Row>}

        {/* Tertiary: x / y / w / h — only when selected */}
        {selected && <Row style={{ borderTop: `1px solid ${colors?.bg3}`, gap: 1, paddingRight: 4, paddingBottom: 4, paddingTop: 3 }}>
            {[['x','X', step?.x], ['y','Y', step?.y], ['w','W', step?.w], ['h','H', step?.h]].map(([key, label, val]) => (
                <Row key={key} style={{ alignItems: 'center', gap: 3, flex: 1 }}>
                    <span style={{ color: colors?.text_dark, fontSize: '0.72em', minWidth: 10, marginLeft: 10 }}>{label}</span>
                    <Input
                        value={val ?? ''}
                        type='number'
                        onBlur={(v) => updateStep(step?.id, { [key]: Number(v) })}
                        style={{ border: 'none', textAlign: 'center', background: colors?.bg, borderRadius: 3, color: colors?.text, fontSize: '0.8em', padding: '1px 4px', width: '100%' }}
                    />
                </Row>
            ))}
        </Row>}

        {/* Actions — only when selected */}
        {selected && <Column style={{ borderTop: `1px solid ${colors?.bg3}` }}>
            <Row style={{ alignItems: 'center', paddingLeft: 22, paddingRight: 6, paddingTop: 3, paddingBottom: 3, background: colors?.bg }}>
                <span style={{ color: colors?.text_dark, fontSize: '0.75em', flexGrow: 1 }}>Actions</span>
                <Icon value='add' size='0.95em' hvColor={colors?.text} hvBg={colors?.bg3} style={{ padding: 3, borderRadius: 3 }} onClick={openAddActionMenu} />
            </Row>
            {(step?.actions || []).map(action => (
                <Row key={action.id} style={{ alignItems: 'center', paddingLeft: 28, paddingRight: 6, paddingTop: 3, paddingBottom: 3, gap: 5, background: colors?.bg2 }}>
                    {/* Color swatch / picker */}
                    <ColorInput
                        value={action.color || '#ff4444'}
                        onSelect={(color) => updateAction(action.id, { color })}
                        onBlur={(color) => updateAction(action.id, { color })}
                        height={14}
                        width={16}
                        style={{ borderRadius: action.type === 'pulse' ? '50%' : 2, flexShrink: 0 }}
                    />
                    {/* Name input */}
                    <Input
                        value={action.name || ''}
                        placeholder={action.type}
                        onBlur={(name) => updateAction(action.id, { name })}
                        style={{ border: 'none', background: 'inherit', flexGrow: 1, color: colors?.text, fontSize: '0.8em', padding: '1px 4px' }}
                    />
                    {/* Anchor toggle */}
                    <div
                        title={`Anchor: ${action.anchor || 'top-left'} — click to cycle`}
                        onClick={() => {
                            const current = action.anchor || 'top-left';
                            const CYCLE = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
                            const next = CYCLE[(CYCLE.indexOf(current) + 1) % CYCLE.length];
                            updateAction(action.id, { anchor: next });
                        }}
                        style={{
                            width: 18,
                            height: 18,
                            borderRadius: 3,
                            background: colors?.bg3,
                            color: colors?.text,
                            fontSize: 11,
                            lineHeight: '18px',
                            textAlign: 'center',
                            cursor: 'pointer',
                            flexShrink: 0,
                            userSelect: 'none',
                        }}
                    >
                        {({ 'top-left': '↖', 'top-right': '↗', 'bottom-right': '↘', 'bottom-left': '↙' })[action.anchor || 'top-left'] ?? '↖'}
                    </div>
                    {/* Reset position */}
                    <Icon value='refresh' size='0.9em' hvColor={colors?.text} hvBg={colors?.bg3} style={{ padding: 3, borderRadius: 3 }}
                        title='Reset position to 100, 100'
                        onClick={() => updateAction(action.id, { x: 100, y: 100 })} />
                    <Icon value='delete' size='0.9em' hvColor={colors?.red} hvBg={colors?.bg3} style={{ padding: 3, borderRadius: 3 }} onClick={() => deleteAction(action.id)} />
                </Row>
            ))}
        </Column>}

        {/* State snapshot — only when selected */}
        {selected && <Row style={{ borderTop: `1px solid ${colors?.bg3}`, alignItems: 'center', paddingLeft: 6, paddingRight: 6, paddingTop: 4, paddingBottom: 4, gap: 6, background: colors?.bg }}>
            {step?.stateSnapshot && <Icon value='check' color={colors?.green} />}
            <span style={{ color: colors?.text_dark, fontSize: '0.75em', flexGrow: 1 }}>
                {step?.stateSnapshot ? 'State saved' : 'No state'}
            </span>
            <Icon
                icon='photo_camera'
                size='0.95em'
                hvColor={colors?.text}
                hvBg={colors?.bg3}
                colored={step?.stateSnapshot ? colors?.green : undefined}
                style={{ padding: 3, borderRadius: 3 }}
                title={step?.stateSnapshot ? 'Edit snapshot properties' : 'Choose state to snapshot'}
                onClick={(e) => { e.stopPropagation(); setShowBuilder(true); }}
            />
            {step?.stateSnapshot && <Icon value='delete' size='0.95em' hvColor={colors?.red} hvBg={colors?.bg3} style={{ padding: 3, borderRadius: 3 }} title='Clear state snapshot' onClick={() => updateStep(step?.id, { stateSnapshot: null })} />}
        </Row>}

        {/* Snapshot builder panel */}
        {showBuilder && (
            <SnapshotBuilderPanel
                step={step}
                colors={colors}
                onClose={() => setShowBuilder(false)}
                onSave={(snap) => updateStep(step?.id, { stateSnapshot: snap })}
            />
        )}
    </Column>
});
