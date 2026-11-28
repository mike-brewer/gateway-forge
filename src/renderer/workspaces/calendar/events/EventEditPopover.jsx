import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { Column, GSpacer, Icon, Row } from "../../../common/dom";
import { ColorInput, DateInput, Input, TimeInput } from "../../../common/input";
import { ParagraphSection } from "../../editor/sections/ParagraphSection";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useRelationsStore } from "../../../stores/useRelationsStore";
import { useStateStore } from "../../../stores/useStateStore";
import { useGetEntityColor } from "../../../utils/hooks/useColorManagement";
import { toUniversalAbs, fromUniversalAbs, formatEventDuration, localToUniversalAbs, toDateObject } from "../utils/structure";
import { useSelectEntity } from "../../../utils/hooks/useSelection";
import { capitalize, getAllProjectTags, ID } from "../../../utils/helpers";
import { EventRepeatSection, getDefaultRepeat } from "./EventRepeatSection";
import { useMenuStore } from "../../../stores/useMenuStore";

const STATIC_ARRAY = Object.freeze([]);

export const EventEditPopover = ({ eventId, calendar, colors, onClose, occurrenceAbs, scope }) => {
    const event = useEntitiesStore((s) => s.byId[eventId]);
    const appFont = useStateStore((s) => s.state?.ui?.fontFamily || 'Rajdhani');

    const [draftName, setDraftName] = useState('');
    const [draftColor, setDraftColor] = useState(null);
    const [draftStart, setDraftStart] = useState(null);
    const [draftEnd, setDraftEnd] = useState(null);
    const [draftDescription, setDraftDescription] = useState('');
    const [draftTags, setDraftTags] = useState([]);
    const [draftImportance, setDraftImportance] = useState(null);
    const [draftRepeat, setDraftRepeat] = useState(() => getDefaultRepeat());

    // Initialize draft from event on open
    useEffect(() => {
        if (!event) return;
        setDraftName(event.name || '');
        setDraftColor(event.data?.color ?? null);

        // When editing a specific occurrence (not 'all'), default the start to
        // the occurrence date so the user sees and edits from that point.
        if (occurrenceAbs != null && scope && scope !== 'all' && calendar) {
            const occUniversalAbs = localToUniversalAbs(calendar, occurrenceAbs);
            const occDateObj = toDateObject(calendar, occurrenceAbs);
            setDraftStart({
                type: 'date',
                abs: occUniversalAbs,
                ...(occDateObj || {}),
            });
            setDraftEnd(null);
        } else {
            setDraftStart(event.data?.start ?? null);
            setDraftEnd(event.data?.end ?? null);
        }

        setDraftDescription(event.data?.description || '');
        setDraftTags(Array.isArray(event.data?.tags) ? event.data.tags : []);
        setDraftImportance(event.data?.importance ?? null);
        setDraftRepeat(event.data?.repeat ?? getDefaultRepeat());
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [eventId, scope, occurrenceAbs]);

    // Close on Escape
    useEffect(() => {
        const handler = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [onClose]);

    const getEntityColor = useGetEntityColor(colors);

    const accentColor = useMemo(() => {
        if (!event) return colors?.text_dark;
        const tempEvent = { ...event, data: { ...event.data, color: draftColor } };
        return getEntityColor(tempEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [draftColor, colors?.text_dark, event?.id]);

    const startDisplay = useMemo(() => {
        if (!draftStart) return null;
        if (draftStart.abs != null) {
            const local = fromUniversalAbs(calendar, draftStart.abs);
            return { ...draftStart, ...local };
        }
        return draftStart;
    }, [draftStart, calendar]);

    const endDisplay = useMemo(() => {
        if (!draftEnd) return null;
        if (draftEnd.abs != null) {
            const local = fromUniversalAbs(calendar, draftEnd.abs);
            return { ...draftEnd, ...local };
        }
        return draftEnd;
    }, [draftEnd, calendar]);

    const durationStr = useMemo(() => {
        if (!draftStart?.abs || !draftEnd?.abs) return null;
        return formatEventDuration(calendar, draftStart, draftEnd);
    }, [calendar, draftStart, draftEnd]);

    const onUpdateStartDate = useCallback((patch) => {
        setDraftStart((prev) => {
            const newDate = { ...prev, ...patch };
            const newAbs = toUniversalAbs(calendar, {
                ...newDate,
                ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 }),
            });
            return { ...newDate, abs: newAbs };
        });
    }, [calendar]);

    const onUpdateEndDate = useCallback((patch) => {
        setDraftEnd((prev) => {
            const newDate = { ...(prev || {}), ...patch };
            const newAbs = toUniversalAbs(calendar, {
                ...newDate,
                ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 }),
            });
            return { ...newDate, abs: newAbs };
        });
    }, [calendar]);

    const addEndDate = useCallback(() => {
        if (!draftStart) return;
        const startLocal = draftStart.abs != null
            ? fromUniversalAbs(calendar, draftStart.abs)
            : { day: draftStart.day ?? 1, month: draftStart.month ?? 0, year: draftStart.year ?? 0 };
        setDraftEnd({
            type: 'date',
            day: startLocal.day ?? 1,
            ...(startLocal.intercalaryId
                ? { intercalaryId: startLocal.intercalaryId }
                : { month: startLocal.month ?? 0 }),
            year: startLocal.year ?? 0,
            abs: draftStart.abs ?? toUniversalAbs(calendar, startLocal),
        });
    }, [draftStart, calendar]);

    const clearEnd = useCallback(() => setDraftEnd(null), []);

    const onDescUpdate = useCallback((_, patch) => {
        setDraftDescription(patch.content);
    }, []);

    const onSave = useCallback(() => {
        const store = useEntitiesStore.getState();
        const current = store.byId[eventId];
        flushSync(() => onClose());

        const sharedData = {
            color:       draftColor,
            description: draftDescription,
            tags:        draftTags,
            importance:  draftImportance,
        };

        // ── Edit only this occurrence ──────────────────────────────────────────
        // Add a skip override on the original, then clone a single-occurrence entity.
        if (scope === 'this' && occurrenceAbs != null) {
            const existingOverrides = current?.data?.repeat?.overrides ?? {};
            store.update(eventId, {
                data: {
                    ...(current?.data || {}),
                    repeat: {
                        ...(current?.data?.repeat || {}),
                        overrides: { ...existingOverrides, [occurrenceAbs]: { skip: true } },
                    },
                },
            });
            // Create a standalone (non-repeating) entity for this one day
            const newEntity = {
                id: ID(),
                type: current?.type ?? 'event',
                subtype: current?.subtype ?? null,
                name: draftName,
                data: {
                    ...(current?.data || {}),
                    ...sharedData,
                    start: draftStart,
                    end:   draftEnd,
                    repeat: null,
                },
            };
            store.create(newEntity);
            return;
        }

        // ── Edit this and following ────────────────────────────────────────────
        // Truncate the original series and fork a new entity from the occurrence.
        if (scope === 'this_and_following' && occurrenceAbs != null) {
            const existingOverrides = current?.data?.repeat?.overrides ?? {};
            store.update(eventId, {
                data: {
                    ...(current?.data || {}),
                    repeat: {
                        ...(current?.data?.repeat || {}),
                        overrides: { ...existingOverrides, [occurrenceAbs]: { splitFrom: occurrenceAbs } },
                    },
                },
            });
            const newEntity = {
                id: ID(),
                type: current?.type ?? 'event',
                subtype: current?.subtype ?? null,
                name: draftName,
                data: {
                    ...(current?.data || {}),
                    ...sharedData,
                    start:  draftStart,
                    end:    draftEnd,
                    repeat: draftRepeat?.enabled
                        ? { ...draftRepeat, overrides: {} }
                        : null,
                },
            };
            store.create(newEntity);
            return;
        }

        // ── Edit all occurrences (default) ─────────────────────────────────────
        store.update(eventId, {
            name: draftName,
            data: {
                ...(current?.data || {}),
                ...sharedData,
                start:  draftStart,
                end:    draftEnd,
                repeat: draftRepeat?.enabled ? draftRepeat : null,
            },
        });
    }, [eventId, draftName, draftColor, draftStart, draftEnd, draftDescription, draftTags, draftImportance, draftRepeat, occurrenceAbs, scope, onClose]);

    if (!event) return null;

    const sectionStyle = {
        gap: 6,
        background: colors?.bg2,
        borderRadius: 6,
        padding: 10,
    };

    const sectionLabelStyle = {
        color: colors?.text,
        fontWeight: 600,
    };

    return createPortal(
        <>
            {/* Backdrop */}
            <div
                onClick={onClose}
                style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.5)',
                    zIndex: 9000,
                }}
            />

            {/* Modal card */}
            <Column
                style={{
                    position: 'fixed',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: '75vw',
                    height: '75vh',
                    zIndex: 9001,
                    fontFamily: `${appFont}, sans-serif`,
                    background: colors?.bg1,
                    border: `1px solid ${colors?.bg3}`,
                    borderRadius: 10,
                    boxShadow: '0 10px 50px rgba(0,0,0,0.5)',
                    overflow: 'hidden',
                }}
            >
                {/* Header */}
                <Row
                    style={{
                        background: colors?.bg2,
                        borderBottom: `1px solid ${colors?.bg3}`,
                        alignItems: 'center',
                        gap: 10,
                        flexShrink: 0,
                    }}
                >
                    <div
                        style={{
                            width: 20,
                            minWidth: 20,
                            maxWidth: 20,
                            height: '100%',
                            display: 'flex',
                            flexGrow: 1,
                            background: accentColor || colors?.bg3,
                            flexShrink: 0,
                        }}
                    />
                    <Icon value='event' size='1.2em' color={accentColor} selected={true} />
                    <Input
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        colors={colors}
                        style={{
                            fontWeight: 'bold',
                            fontSize: '1.1em',
                            border: 'none',
                            background: 'transparent',
                            color: colors?.text,
                            flexGrow: 1,
                            minWidth: 0,
                        }}
                        placeholder="Event name"
                    />
                    <GSpacer />
                    {durationStr && (
                        <Row style={{ alignItems: 'center', gap: 5, color: colors?.text_dark, fontSize: '0.82em', flexShrink: 0, marginRight: 8 }}>
                            <Icon value='timer' size='1em' selected={true} color={accentColor} />
                            <span>{durationStr}</span>
                        </Row>
                    )}
                    <Row style={{ alignItems: 'center', gap: 2, flexShrink: 0, marginRight: 8 }}>
                        {[1, 2, 3, 4, 5].map((n) => (
                            <Icon
                                key={n}
                                value='star'
                                size='1.1em'
                                selected={n <= (draftImportance ?? 0)}
                                color={n <= (draftImportance ?? 0) ? '#f0b429' : colors?.bg3}
                                hvColor='#f0b429'
                                title={['', 'Trivial', 'Minor', 'Notable', 'Major', 'Critical'][n]}
                                onClick={() => setDraftImportance(draftImportance === n ? null : n)}
                                style={{ cursor: 'pointer' }}
                            />
                        ))}
                    </Row>
                    <ColorInput
                        value={accentColor || ''}
                        onBlur={setDraftColor}
                        onSelect={setDraftColor}
                        style={{ borderRadius: 5, border: `1px solid ${colors?.bg3}` }}
                        width={18}
                        height={18}
                    />
                    <Icon
                        value='close'
                        size='1em'
                        onClick={onClose}
                        bg={`${colors?.red}22`}
                        hvBg={`${colors?.red}44`}
                        color={colors?.red}
                        hvColor={colors?.red}
                        style={{ cursor: 'pointer', marginLeft: 6, borderLeft: `1px solid ${colors?.bg3}`, padding: 6 }}
                    />
                </Row>

                {/* Scrollable body */}
                <Column
                    style={{
                        flexGrow: 1,
                        overflowY: 'auto',
                        padding: '14px',
                        gap: 12,
                        scrollbarWidth: 'thin',
                    }}
                >
                    {/* Description */}
                    <Column style={{ background: colors?.bg, borderRadius: 6, minHeight: 80 }}>
                        <ParagraphSection
                            section={{ id: `event-edit-desc-${eventId}`, content: draftDescription }}
                            updateSection={onDescUpdate}
                            isIsolated={true}
                            padding={'8px 12px'}
                            fontSize={14}
                            colors={colors}
                        />
                    </Column>

                    {/* Start / End dates + Tags */}
                    <Row style={{gap: 10, flexWrap: 'wrap'}}>
                        <Column style={sectionStyle}>
                            <Row style={{ alignItems: 'center', gap: 6 }}>
                                <Icon value='start' size='1.1em' selected={true} />
                                <div style={sectionLabelStyle}>Start</div>
                                <GSpacer />
                                {draftStart && (
                                    <div style={{ color: colors?.text_dark, fontSize: '0.85em' }}>
                                        {capitalize(draftStart.type)}
                                    </div>
                                )}
                            </Row>
                            {draftStart
                                ? <>
                                    <DateInput value={startDisplay} onUpdate={onUpdateStartDate} colors={colors} calendar={calendar} />
                                    <TimeInput value={startDisplay} onUpdate={onUpdateStartDate} colors={colors} calendar={calendar} />
                                </>
                                : <div style={{ color: colors?.text_dark, fontSize: '0.85em' }}>No start date set</div>
                            }
                        </Column>

                        {/* End date */}
                        <Column style={sectionStyle}>
                            <Row style={{ alignItems: 'center', gap: 6 }}>
                                <Icon value='end' size='1.1em' selected={true} />
                                <div style={sectionLabelStyle}>End</div>
                                <GSpacer />
                                {!draftEnd
                                    ? <Icon value='add' size='1.1em' onClick={addEndDate} />
                                    : <Icon value='remove' size='1.1em' color={colors?.red} onClick={clearEnd} />
                                }
                            </Row>
                            {draftEnd
                                ? <>
                                    <DateInput value={endDisplay} onUpdate={onUpdateEndDate} colors={colors} calendar={calendar} />
                                    <TimeInput value={endDisplay} onUpdate={onUpdateEndDate} colors={colors} calendar={calendar} />
                                </>
                                : <div style={{ color: colors?.text_dark, fontSize: '0.85em' }}>No end date set</div>
                            }
                        </Column>

                        {/* Tags */}
                        <EventTagsSection
                            tags={draftTags}
                            onChange={setDraftTags}
                            colors={colors}
                            sectionStyle={sectionStyle}
                            labelStyle={sectionLabelStyle}
                        />

                        {/* Repeat */}
                        <EventRepeatSection
                            value={draftRepeat}
                            onChange={setDraftRepeat}
                            calendar={calendar}
                            colors={colors}
                            sectionStyle={sectionStyle}
                            labelStyle={sectionLabelStyle}
                        />
                    </Row>

                    {/* Locations */}
                    <EventLocationsSection
                        event={event}
                        colors={colors}
                        sectionStyle={sectionStyle}
                        labelStyle={sectionLabelStyle}
                    />

                    {/* Participants */}
                    <EventParticipantsSection
                        event={event}
                        colors={colors}
                        sectionStyle={sectionStyle}
                        labelStyle={sectionLabelStyle}
                    />
                </Column>

                {/* Footer */}
                <Row
                    style={{
                        padding: '10px 16px',
                        background: colors?.bg2,
                        borderTop: `1px solid ${colors?.bg3}`,
                        gap: 10,
                        justifyContent: 'flex-end',
                        flexShrink: 0,
                    }}
                >
                    <div
                        onClick={onClose}
                        style={{
                            padding: '6px 20px',
                            borderRadius: 6,
                            cursor: 'pointer',
                            background: colors?.bg3,
                            color: colors?.text_dark,
                            fontWeight: 600,
                            fontSize: '0.9em',
                            userSelect: 'none',
                        }}
                    >
                        Cancel
                    </div>
                    <div
                        onClick={onSave}
                        style={{
                            padding: '6px 20px',
                            borderRadius: 6,
                            cursor: 'pointer',
                            background: colors?.blue || '#4a9eff',
                            color: '#fff',
                            fontWeight: 600,
                            fontSize: '0.9em',
                            userSelect: 'none',
                        }}
                    >
                        Save
                    </div>
                </Row>
            </Column>
        </>,
        document.body
    );
};

// ─── Importance ──────────────────────────────────────────────────────────────

const IMPORTANCE_LABELS = ['', 'Trivial', 'Minor', 'Notable', 'Major', 'Critical'];

const EventImportanceSection = ({ value, onChange, colors, accentColor, sectionStyle, labelStyle }) => {
    return (
        <Column style={sectionStyle}>
            <Row style={{ alignItems: 'center', gap: 6 }}>
                <Icon value='star' size='1.1em' selected={!!value} color={value ? accentColor : undefined} />
                <div style={labelStyle}>Importance</div>
                {value != null && (
                    <>
                        <div style={{ color: colors?.text_dark, fontSize: '0.82em', marginLeft: 2 }}>
                            {IMPORTANCE_LABELS[value] || ''}
                        </div>
                        <GSpacer />
                        <Icon
                            value='close'
                            size='0.85em'
                            hvColor={colors?.red}
                            onClick={() => onChange(null)}
                            style={{ cursor: 'pointer', opacity: 0.6 }}
                        />
                    </>
                )}
            </Row>
            <Row style={{ gap: 6 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                    <div
                        key={n}
                        onClick={() => onChange(value === n ? null : n)}
                        title={IMPORTANCE_LABELS[n]}
                        style={{
                            width: 22,
                            height: 22,
                            borderRadius: 4,
                            border: `2px solid ${n <= (value ?? 0) ? accentColor || colors?.blue || '#4a9eff' : colors?.bg3}`,
                            background: n <= (value ?? 0) ? accentColor || colors?.blue || '#4a9eff' : 'transparent',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.75em',
                            color: n <= (value ?? 0) ? '#fff' : colors?.text_dark,
                            fontWeight: 700,
                            userSelect: 'none',
                            transition: 'background 0.12s, border-color 0.12s',
                        }}
                    >
                        {n}
                    </div>
                ))}
            </Row>
        </Column>
    );
};

// ─── Tags ─────────────────────────────────────────────────────────────────────

const EventTagsSection = ({ tags, onChange, colors, sectionStyle, labelStyle }) => {
    const [addingTag, setAddingTag] = useState(false);
    const [inputValue, setInputValue] = useState('');

    const addTag = useCallback((newTag) => {
        if (!newTag) return;
        newTag = newTag.trim().toLowerCase();
        if (!newTag || tags.includes(newTag)) { setInputValue(''); setAddingTag(false); return; }
        onChange([...tags, newTag]);
        setInputValue('');
        setAddingTag(false);
    }, [tags, onChange]);

    const removeTag = useCallback((tag) => {
        onChange(tags.filter((t) => t !== tag));
    }, [tags, onChange]);

    const selectTag = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const currentTags = tags;
        const collection = getAllProjectTags()
            .filter((t) => !currentTags.includes(t))
            .map((t) => ({ id: t, label: capitalize(t), value: t }));
        openMenu('event-tag-selection', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
            onSelect: (item) => {
                setInputValue(capitalize(item.value));
                closeMenu('event-tag-selection');
            },
        });
    }, [tags]);

    const onTagContextMenu = useCallback((e, tag) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.preventDefault();
        e.stopPropagation();
        openMenu('event-tag-item-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{
                options: [{
                    label: 'Remove Tag',
                    icon: 'delete',
                    color: colors?.red,
                    action: () => { removeTag(tag); closeMenu('event-tag-item-menu'); },
                }],
            }],
        });
    }, [removeTag, colors?.red]);

    return (
        <Column style={sectionStyle}>
            <Row style={{ color: colors?.text, alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                <Icon value='tag' size='1.1em' selected={true} fillOnHover={true} hvColor={colors?.violet} color={colors?.violet} style={{ marginRight: 4 }} />
                <Row style={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
                    {tags.map((tag) => (
                        <Row
                            key={tag}
                            onContextMenu={(e) => onTagContextMenu(e, tag)}
                            style={{
                                fontSize: '0.9em',
                                background: `${colors?.violet}22`,
                                border: `1px solid ${colors?.violet}44`,
                                padding: '2px 5px',
                                borderRadius: 4,
                                alignItems: 'center',
                                gap: 2,
                                color: colors?.violet,
                                cursor: 'pointer',
                            }}
                        >
                            <div>#</div>
                            <div>{capitalize(tag)}</div>
                        </Row>
                    ))}
                </Row>
                {!addingTag && (
                    <Icon value='add' size='1.1em' onClick={() => setAddingTag(true)} />
                )}
            </Row>
            {addingTag && (
                <Row style={{ margin: 2, alignItems: 'center' }}>
                    <Icon value='close' size='1em' color={colors?.red} onClick={() => { setAddingTag(false); setInputValue(''); }} style={{ padding: 3 }} />
                    <Input
                        value={inputValue}
                        onChange={setInputValue}
                        style={{ flexGrow: 1, border: 'none' }}
                        placeholder='New Tag'
                        colors={colors}
                    />
                    <Icon value='down' size='1em' style={{ padding: 3 }} onClick={selectTag} />
                    <Icon value='save' size='1em' color={colors?.green} style={{ padding: 3 }} onClick={() => addTag(inputValue)} />
                </Row>
            )}
        </Column>
    );
};

// ─── Locations ───────────────────────────────────────────────────────────────

const EventLocationsSection = ({ event, colors, sectionStyle, labelStyle }) => {
    const locationRelIds = useRelationsStore((s) => s.byTypeBySource['location']?.[event.id] || STATIC_ARRAY);
    const locationRels = useMemo(() => (
        locationRelIds.map((relId) => {
            const rel = useRelationsStore.getState().byId[relId];
            const ent = useEntitiesStore.getState().byId[rel?.target];
            return ent ? { relId, entity: ent } : null;
        }).filter(Boolean)
    ), [locationRelIds]);

    const selectLocation = useSelectEntity([], (ent) => {
        if (!ent) return;
        useRelationsStore.getState().create({ id: ID(), type: 'location', source: event.id, target: ent.id });
    });

    const removeLocation = useCallback((relId) => {
        useRelationsStore.getState().delete([relId]);
    }, []);

    return (
        <Column style={sectionStyle}>
            <Row style={{ alignItems: 'center', gap: 6 }}>
                <Icon value='location' size='1.1em' selected={true} />
                <div style={labelStyle}>Locations</div>
                <GSpacer />
                <Icon value='add' size='1.1em' onClick={selectLocation} />
            </Row>
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                {locationRels.map(({ relId, entity }) => (
                    <EntityChip key={relId} entity={entity} colors={colors} onRemove={() => removeLocation(relId)} />
                ))}
            </Row>
        </Column>
    );
};

// ─── Participants ─────────────────────────────────────────────────────────────

const EventParticipantsSection = ({ event, colors, sectionStyle, labelStyle }) => {
    const participantRelIds = useRelationsStore((s) => s.byTypeBySource['participant']?.[event.id] || STATIC_ARRAY);
    const participantRels = useMemo(() => (
        participantRelIds.map((relId) => {
            const rel = useRelationsStore.getState().byId[relId];
            const ent = useEntitiesStore.getState().byId[rel?.target];
            return ent ? { relId, entity: ent } : null;
        }).filter(Boolean)
    ), [participantRelIds]);

    const selectParticipant = useSelectEntity([], (ent) => {
        if (!ent) return;
        useRelationsStore.getState().create({ id: ID(), type: 'participant', source: event.id, target: ent.id });
    });

    const removeParticipant = useCallback((relId) => {
        useRelationsStore.getState().delete([relId]);
    }, []);

    return (
        <Column style={sectionStyle}>
            <Row style={{ alignItems: 'center', gap: 6 }}>
                <Icon value='character' size='1.1em' selected={true} />
                <div style={labelStyle}>Participants</div>
                <GSpacer />
                <Icon value='add' size='1.1em' onClick={selectParticipant} />
            </Row>
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                {participantRels.map(({ relId, entity }) => (
                    <EntityChip key={relId} entity={entity} colors={colors} onRemove={() => removeParticipant(relId)} />
                ))}
            </Row>
        </Column>
    );
};

// ─── Entity chip ──────────────────────────────────────────────────────────────

const EntityChip = ({ entity, colors, onRemove }) => {
    const getEntityColor = useGetEntityColor(colors);
    const color = getEntityColor?.(entity);
    return (
        <Row style={{ fontSize: '0.9em', background: colors?.bg1, borderRadius: 3, padding: '0px 6px 0px 0px', color, alignItems: 'center' }}>
            <Icon value={entity?.subtype} value2={entity?.type} size='1.1em' fillOnHover={true} selected={true} hvColor={color} />
            <div style={{ marginLeft: 4 }}>{entity?.name}</div>
            {onRemove && (
                <Icon
                    value='close'
                    size='0.75em'
                    hvColor={colors?.red}
                    onClick={(e) => { e.stopPropagation(); onRemove(); }}
                    style={{ marginLeft: 4, cursor: 'pointer', opacity: 0.6 }}
                />
            )}
        </Row>
    );
};
