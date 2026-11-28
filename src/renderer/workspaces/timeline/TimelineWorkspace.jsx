import { useCallback, useEffect } from "react";
import { AnimatePresence } from "motion/react";
import { Column, Icon } from "../../common/dom"
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useStateStore } from "../../stores/useStateStore";
import { TimelineToolbar } from "./TimelineToolbar";
import { TimelineView } from "./TimelineView";
import { TimelineControls } from "./TimelineControls";
import { TimelineChronology } from "./chronology/TimelineChronology";
import { NoCalendarSelected } from "../calendar/NoCalendarSelected";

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



const STATIC_ARRAY = Object.freeze([]);

export const TimelineWorkspace = ({ layoutIndex, colors, resizeDeps, entityId }) => {
    const calendarId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarId);
    const calendar = useEntitiesStore((s) => s.byId[calendarId]);
    const updateLayout = useStateStore((s) => s.updateLayout);
    const timelinePanel      = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.timelinePanel);
    const eventView          = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.eventView ?? 'normal');
    const showEras           = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.showTimelineEras ?? true);
    const timelineSelectedId   = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.timelineSelectedId ?? null);
    const timelineSelectedType = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.timelineSelectedType ?? null);
    const timelineActiveGroups = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.timelineActiveGroups ?? STATIC_ARRAY);
    const showDocuments = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.showDocuments ?? true);
    const timelineView = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.timelineView ?? 'scaled');


    useEffect(() => {
        if (calendar?.deleted_at) {
            updateLayout(layoutIndex, { calendarId: null });
        }
    }, [calendar?.deleted_at, layoutIndex, updateLayout]);

    const hasMonths = (calendar?.data?.months?.length ?? 0) > 0;

    const openCalendarMonths = useCallback(() => {
        updateLayout(layoutIndex, { workspace: 'calendar', calendarPanel: 'controls' });
    }, [layoutIndex, updateLayout]);

    const showControls = !!calendar && timelineView === 'scaled';

    return <Column style={{flexGrow: 1, position: 'relative', overflow: 'hidden'}}>

        {!calendar && <>
            <TimelineToolbar showEras={showEras} showDocuments={showDocuments} calendar={calendar} timelinePanel={timelinePanel} eventView={eventView} layoutIndex={layoutIndex} colors={colors}
                timelineSelectedId={timelineSelectedId} timelineSelectedType={timelineSelectedType} timelineActiveGroups={timelineActiveGroups} timelineView={timelineView} />
            <NoCalendarSelected colors={colors} layoutIndex={layoutIndex} />
        </>}

        {calendar && timelineView === 'scaled' && <>
            <TimelineToolbar showEras={showEras} showDocuments={showDocuments} calendar={calendar} timelinePanel={timelinePanel} eventView={eventView} layoutIndex={layoutIndex} colors={colors}
                timelineSelectedId={timelineSelectedId} timelineSelectedType={timelineSelectedType} timelineActiveGroups={timelineActiveGroups} timelineView={timelineView} />
            <div style={{ position: 'relative', flexGrow: 1, overflow: 'hidden', display: 'flex' }}>
                <TimelineView calendar={calendar} layoutIndex={layoutIndex} showEras={showEras} showDocuments={showDocuments} colors={colors} resizeDeps={resizeDeps} eventView={eventView}
                    timelineSelectedId={timelineSelectedId} timelineSelectedType={timelineSelectedType} timelineActiveGroups={timelineActiveGroups} />
                {!hasMonths && (
                    <div style={noMonthsPromptStyle}>
                        <div style={noMonthsCardStyle(colors)}>
                            <Icon value='month' size='2em' color={colors?.text_dark} />
                            <div style={{ color: colors?.text, fontWeight: 600, fontSize: '1em' }}>No months defined</div>
                            <div style={{ color: colors?.text_dark, fontSize: '0.85em', lineHeight: 1.5 }}>
                                Add months in the calendar controls panel to start using the timeline.
                            </div>
                            <div
                                onClick={openCalendarMonths}
                                style={{
                                    marginTop: 4, padding: '7px 18px', borderRadius: 8, cursor: 'pointer',
                                    background: colors?.blue, color: '#fff', fontWeight: 600, fontSize: '0.9em',
                                    display: 'flex', alignItems: 'center', gap: 6,
                                }}
                            >
                                <Icon value='calendar' size='1em' color='#fff' />
                                Open Calendar Controls
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>}

        {calendar && timelineView === 'chronology' && <>
            <TimelineToolbar showEras={showEras} showDocuments={showDocuments} calendar={calendar} timelinePanel={timelinePanel} eventView={eventView} layoutIndex={layoutIndex} colors={colors}
                timelineSelectedId={timelineSelectedId} timelineSelectedType={timelineSelectedType} timelineActiveGroups={timelineActiveGroups} timelineView={timelineView} />
            <div style={{ position: 'relative', flexGrow: 1, overflow: 'hidden', display: 'flex' }}>
                <TimelineChronology calendar={calendar} layoutIndex={layoutIndex} colors={colors}
                    showDocuments={showDocuments}
                    timelineActiveGroups={timelineActiveGroups} timelineSelectedId={timelineSelectedId} timelineSelectedType={timelineSelectedType} />
                {!hasMonths && (
                    <div style={noMonthsPromptStyle}>
                        <div style={noMonthsCardStyle(colors)}>
                            <Icon value='month' size='2em' color={colors?.text_dark} />
                            <div style={{ color: colors?.text, fontWeight: 600, fontSize: '1em' }}>No months defined</div>
                            <div style={{ color: colors?.text_dark, fontSize: '0.85em', lineHeight: 1.5 }}>
                                Add months in the calendar controls panel to start using the timeline.
                            </div>
                            <div
                                onClick={openCalendarMonths}
                                style={{
                                    marginTop: 4, padding: '7px 18px', borderRadius: 8, cursor: 'pointer',
                                    background: colors?.blue, color: '#fff', fontWeight: 600, fontSize: '0.9em',
                                    display: 'flex', alignItems: 'center', gap: 6,
                                }}
                            >
                                <Icon value='calendar' size='1em' color='#fff' />
                                Open Calendar Controls
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </>}

        <AnimatePresence>
            {showControls && <TimelineControls key="timeline-controls" calendar={calendar} layoutIndex={layoutIndex} colors={colors} showDocuments={showDocuments} />}
        </AnimatePresence>
    </Column>
};