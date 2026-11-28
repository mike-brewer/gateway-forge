import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useStateStore } from "../../stores/useStateStore";
import { CalendarControls } from "./CalendarControls";
import { CalendarEvents } from "./CalendarEvents";
import { CalendarToolbar } from "./CalendarToolbar";
import { CalendarView } from "./CalendarView";
import { NoCalendarSelected } from "./NoCalendarSelected";
import { EventEditPopover } from "./events/EventEditPopover";
import { ID } from "../../utils/helpers";







const workspaceStyle = { flexGrow: 1, overflow: 'hidden' };

const noMonthsPromptStyle = {
    position: 'absolute', inset: 0, display: 'flex',
    alignItems: 'center', justifyContent: 'center',
    pointerEvents: 'none', zIndex: 10,
};

const noMonthsCardStyle = (colors) => ({
    pointerEvents: 'all',
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    gap: 12, padding: '28px 32px', borderRadius: 14,
    background: colors?.bg2, border: `1px solid ${colors?.bg3}`,
    boxShadow: '0 4px 24px rgba(0,0,0,0.18)', maxWidth: 320, textAlign: 'center',
});

export const CalendarWorkspace = ({ layoutIndex, colors }) => {
    const [editPopover, setEditPopover] = useState(null); // { eventId, occurrenceAbs?, scope? }
    const [scopeDialog, setScopeDialog] = useState(null); // { eventId, occurrenceAbs }
    const [endDropDialog, setEndDropDialog] = useState(null); // { eventId, newEndDate, occurrenceAbs }
    const calendarId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarId);
    const calendar = useEntitiesStore((s) => s.byId[calendarId]);
    const appFont = useStateStore((s) => s.state?.ui?.fontFamily || 'Rajdhani');
    const calendarPanel = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarPanel);
    const updateLayout = useStateStore((s) => s.updateLayout);
    const calendarView = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarView ?? 'month');
    const displayMode = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarDisplayMode ?? 'normal');
    const showDocuments = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.showDocuments ?? true);
    const heatmapTab = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarHeatmapTab ?? 'events');

    const hasMonths = (calendar?.data?.months?.length ?? 0) > 0;

    const openMonthsControls = useCallback(() => {
        updateLayout(layoutIndex, { calendarPanel: 'controls' });
    }, [layoutIndex, updateLayout]);

    // Handle opening the event editor. When the event is repeating and an
    // occurrence abs day is provided, show a scope picker first.
    const handleEdit = useCallback((eventId, occurrenceAbs) => {
        const entity = useEntitiesStore.getState().byId[eventId];
        const isRepeating = !!entity?.data?.repeat?.enabled;
        if (isRepeating && occurrenceAbs != null) {
            setScopeDialog({ eventId, occurrenceAbs });
        } else {
            setEditPopover({ eventId });
        }
    }, []);

    const handleRepeatEndDrop = useCallback((eventId, newEndDate, occurrenceAbs) => {
        setEndDropDialog({ eventId, newEndDate, occurrenceAbs });
    }, []);

    useEffect(() => {
        if (calendar?.deleted_at) {
            updateLayout(layoutIndex, { calendarId: null, calendarPanel: null });
        }
    }, [calendar?.deleted_at]);

    return <Column style={workspaceStyle}>

        {!calendar && <Column style={workspaceStyle}>
            <CalendarToolbar calendar={calendar} calendarPanel={calendarPanel} layoutIndex={layoutIndex} colors={colors} 
                calendarView={calendarView} displayMode={displayMode} />
            <NoCalendarSelected colors={colors} layoutIndex={layoutIndex} />
        </Column>}

        {calendar && <>
            <CalendarToolbar calendar={calendar} calendarPanel={calendarPanel} layoutIndex={layoutIndex} colors={colors} 
                    calendarView={calendarView} displayMode={displayMode} showDocuments={showDocuments} />
            
            <Row style={workspaceStyle}>
                {calendarPanel === 'controls' && <CalendarControls calendar={calendar} layoutIndex={layoutIndex} colors={colors} />}
                {calendarPanel === 'events' && <CalendarEvents calendar={calendar} layoutIndex={layoutIndex} colors={colors} showDocuments={showDocuments} onEdit={handleEdit} />}

                <div style={{ position: 'relative', flexGrow: 1, overflow: 'hidden', display: 'flex' }}>
                    <CalendarView calendar={calendar} layoutIndex={layoutIndex} colors={colors} calendarView={calendarView} displayMode={displayMode} showDocuments={showDocuments} heatmapTab={heatmapTab} onEdit={handleEdit} onRepeatEndDrop={handleRepeatEndDrop} />

                    {!hasMonths && (
                        <div style={noMonthsPromptStyle}>
                            <div style={noMonthsCardStyle(colors)}>
                                <Icon value='month' size='2em' color={colors?.text_dark} />
                                <div style={{ color: colors?.text, fontWeight: 600, fontSize: '1em' }}>No months defined</div>
                                <div style={{ color: colors?.text_dark, fontSize: '0.85em', lineHeight: 1.5 }}>
                                    Add months in the calendar controls panel to start building your calendar.
                                </div>
                                <div
                                    onClick={openMonthsControls}
                                    style={{
                                        marginTop: 4, padding: '7px 18px', borderRadius: 8, cursor: 'pointer',
                                        background: colors?.blue, color: '#fff', fontWeight: 600, fontSize: '0.9em',
                                        display: 'flex', alignItems: 'center', gap: 6,
                                    }}
                                >
                                    <Icon value='settings' size='1em' color='#fff' />
                                    Open Controls Panel
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </Row>

        </>}

        {editPopover && (
            <EventEditPopover
                eventId={editPopover.eventId}
                calendar={calendar}
                colors={colors}
                occurrenceAbs={editPopover.occurrenceAbs}
                scope={editPopover.scope}
                onClose={() => setEditPopover(null)}
            />
        )}

        {endDropDialog && (
            <OccurrenceScopeDialog
                colors={colors}
                appFont={appFont}
                scopeOptions={END_DROP_SCOPE_OPTIONS}
                dialogTitle="Resize Recurring Event"
                dialogPrompt="Which occurrences should use the new end date?"
                onClose={() => setEndDropDialog(null)}
                onSelect={(scope) => {
                    const { eventId, newEndDate, occurrenceAbs } = endDropDialog;
                    setEndDropDialog(null);
                    const store = useEntitiesStore.getState();
                    const entity = store.byId?.[eventId];
                    if (!entity) return;
                    if (scope === 'all') {
                        store.update(eventId, { data: { ...entity.data, end: newEndDate } });
                    } else if (scope === 'this_and_following' && occurrenceAbs != null) {
                        // Mark this occurrence as a split point on the original event.
                        const overrides = {
                            ...(entity.data?.repeat?.overrides ?? {}),
                            [occurrenceAbs]: {
                                ...(entity.data?.repeat?.overrides?.[occurrenceAbs] ?? {}),
                                splitFrom: occurrenceAbs,
                            },
                        };
                        store.update(eventId, {
                            data: { ...entity.data, repeat: { ...entity.data.repeat, overrides } },
                        });
                        // Fork a new entity starting from this occurrence with the new end date.
                        store.create({
                            ...entity,
                            id: ID(),
                            data: {
                                ...entity.data,
                                start: { ...(entity.data?.start ?? {}), abs: occurrenceAbs },
                                end: newEndDate,
                                repeat: { ...entity.data.repeat, overrides: {} },
                            },
                        });
                    }
                }}
            />
        )}

        {scopeDialog && (
            <OccurrenceScopeDialog
                colors={colors}
                appFont={appFont}
                onClose={() => setScopeDialog(null)}
                onSelect={(scope) => {
                    setScopeDialog(null);
                    if (scope === 'all') {
                        setEditPopover({ eventId: scopeDialog.eventId });
                    } else {
                        setEditPopover({
                            eventId: scopeDialog.eventId,
                            occurrenceAbs: scopeDialog.occurrenceAbs,
                            scope,
                        });
                    }
                }}
            />
        )}
    </Column>
};

// ─── Occurrence scope dialog ───────────────────────────────────────────────────────────

const SCOPE_OPTIONS = [
    { value: 'this',              label: 'Edit this occurrence',        sub: 'Only this one event instance will be changed' },
    { value: 'this_and_following', label: 'Edit this and following',    sub: 'This occurrence and all future ones will be changed' },
    { value: 'all',               label: 'Edit all occurrences',        sub: 'The change applies to every occurrence of this event' },
];

const END_DROP_SCOPE_OPTIONS = [
    { value: 'this_and_following', label: 'Change this and following',  sub: 'This occurrence and all future ones will use the new end date' },
    { value: 'all',               label: 'Change all occurrences',      sub: 'Every occurrence of this event will use the new end date' },
];

function OccurrenceScopeDialog({ colors, appFont, onClose, onSelect, scopeOptions, dialogTitle, dialogPrompt }) {
    const options = scopeOptions ?? SCOPE_OPTIONS;
    const title = dialogTitle ?? 'Edit Recurring Event';
    const prompt = dialogPrompt ?? 'Which occurrences would you like to edit?';
    return createPortal(
        <>
            <div
                onClick={onClose}
                style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9100 }}
            />
            <Column
                style={{
                    position: 'fixed', top: '50%', left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 360, zIndex: 9101,
                    background: colors?.bg1,
                    border: `1px solid ${colors?.bg3}`,
                    borderRadius: 10,
                    boxShadow: '0 10px 50px rgba(0,0,0,0.5)',
                    overflow: 'hidden',
                    fontFamily: `${appFont}, sans-serif`,
                }}
            >
                {/* Header */}
                <Row style={{
                    background: colors?.bg2,
                    borderBottom: `1px solid ${colors?.bg3}`,
                    alignItems: 'center', gap: 10, padding: '10px 14px',
                    flexShrink: 0,
                }}>
                    <Icon value='cycle' size='1.1em' selected={true} />
                    <div style={{ fontWeight: 700, color: colors?.text, fontSize: '1em' }}>{title}</div>
                    <GSpacer />
                    <Icon
                        value='close' size='1em' onClick={onClose}
                        color={colors?.red} hvColor={colors?.red}
                        style={{ cursor: 'pointer', opacity: 0.7 }}
                    />
                </Row>

                {/* Options */}
                <Column style={{ padding: '10px 12px', gap: 4 }}>
                    <div style={{ fontSize: '0.82em', color: colors?.text_dark, marginBottom: 4 }}>
                        {prompt}
                    </div>
                    {options.map(opt => (
                        <Row
                            key={opt.value}
                            onClick={() => onSelect(opt.value)}
                            style={{
                                alignItems: 'flex-start', gap: 10,
                                padding: '10px 12px', borderRadius: 6, cursor: 'pointer',
                                background: colors?.bg2,
                                border: `1px solid ${colors?.bg3}`,
                                transition: 'background 0.1s',
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = colors?.bg3}
                            onMouseLeave={e => e.currentTarget.style.background = colors?.bg2}
                        >
                            <Column style={{ gap: 2, flex: 1 }}>
                                <div style={{ fontWeight: 600, color: colors?.text, fontSize: '0.9em' }}>{opt.label}</div>
                                <div style={{ color: colors?.text_dark, fontSize: '0.78em', lineHeight: 1.4 }}>{opt.sub}</div>
                            </Column>
                            <Icon value='right' size='0.9em' color={colors?.text_dark} style={{ marginTop: 2, flexShrink: 0 }} />
                        </Row>
                    ))}
                </Column>
            </Column>
        </>,
        document.body
    );
}