import { useCallback, useMemo, useState } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useStateStore } from "../../stores/useStateStore";
import { CALENDAR_TEMPLATES } from "./utils/calendarTemplates";
import { motion } from 'motion/react';


const STATIC_ARRAY = Object.freeze([]);

export const NoCalendarSelected = ({ colors, layoutIndex }) => {

    const calendarsByType = useEntitiesStore((s) => s.byType?.calendar);
    const existingCalendars = useMemo(() => {
        if (!calendarsByType) return STATIC_ARRAY;
        const filtered = calendarsByType.filter((e) => !e.deleted_at);
        return filtered.length ? filtered : STATIC_ARRAY;
    }, [calendarsByType]);

    const openCalendar = useCallback((calId) => {
        useStateStore.getState().updateLayout(layoutIndex, { calendarId: calId });
    }, [layoutIndex]);

    const createBlankCalendar = useCallback(async () => {
        const newCal = await useEntitiesStore.getState().create({
            type: 'calendar',
            name: 'New Calendar',
        });
        if (newCal?.id) useStateStore.getState().updateLayout(layoutIndex, { calendarId: newCal.id });
    }, [layoutIndex]);

    const createFromTemplate = useCallback(async (template) => {
        const data = template.build();
        const newCal = await useEntitiesStore.getState().create({
            type: 'calendar',
            name: template.label,
            data,
        });
        if (newCal?.id) useStateStore.getState().updateLayout(layoutIndex, { calendarId: newCal.id });
    }, [layoutIndex]);

    const [hoveredKey, setHoveredKey] = useState(null);

    return (
        <Column style={{ flexGrow: 1, overflow: 'auto',  alignItems: 'center' }}>
            <Column style={{ alignItems: 'center', gap: 24, padding: '40px 32px', maxWidth: 520, height: 1000 }}>

                {/* ── Hero ── */}
                <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.4, delay: 0.05 }}
                    style={{
                        width: 72, height: 72, borderRadius: 16, background: colors?.bg2,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                >
                    <Icon value='calendar' size='2.4em' color={colors?.text_dark} />
                </motion.div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.08 }}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}
                >
                    <span style={{ fontSize: '1.1em', fontWeight: 600 }}>No calendar selected</span>
                    <span style={{ fontSize: '0.85em', opacity: 0.5, textAlign: 'center' }}>
                        Open an existing calendar or create one from a template.
                    </span>
                </motion.div>

                {/* ── Existing calendars ── */}
                {existingCalendars.length > 0 && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.25, delay: 0.1 }}
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: '100%' }}
                    >
                        <span style={{ fontSize: '0.8em', fontWeight: 600, opacity: 0.45, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                            Your Calendars
                        </span>
                        <Row style={{ flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                            {existingCalendars.map((cal, i) => (
                                <motion.div
                                    key={cal.id}
                                    initial={{ opacity: 0, y: 12 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.2, delay: 0.12 + i * 0.03 }}
                                    onClick={() => openCalendar(cal.id)}
                                    style={{
                                        display: 'flex', alignItems: 'center', gap: 8,
                                        background: colors?.bg2, borderRadius: 8,
                                        padding: '8px 14px', cursor: 'pointer',
                                        border: '1px solid transparent',
                                        transition: 'background 0.15s, border-color 0.15s',
                                    }}
                                    whileHover={{ backgroundColor: colors?.bg3, borderColor: colors?.bg3, transition: { duration: 0.15, delay: 0 } }}
                                    whileTap={{ scale: 0.97, transition: { duration: 0.1, delay: 0 } }}
                                >
                                    <Icon value='calendar' size='1.1em' color={colors?.text_dark} />
                                    <span style={{ fontSize: '0.9em', fontWeight: 500 }}>{cal.name || 'Untitled'}</span>
                                    {cal.data?.months && (
                                        <span style={{ fontSize: '0.7em', opacity: 0.4, marginLeft: 4 }}>
                                            {cal.data.months.length} months
                                        </span>
                                    )}
                                </motion.div>
                            ))}
                        </Row>
                    </motion.div>
                )}

                {/* ── Blank + Templates grid ── */}
                <Row style={{ flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
                    {/* Blank calendar */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: 0.15 }}
                    >
                        <Column className='transition'
                            onClick={createBlankCalendar}
                            onMouseEnter={() => setHoveredKey('_blank')}
                            onMouseLeave={() => setHoveredKey(null)}
                            style={{
                                width: 120, alignItems: 'center', cursor: 'pointer',
                                border: `1px solid ${hoveredKey === '_blank' ? colors?.blue + '44' : colors?.bg3}`,
                                background: hoveredKey === '_blank' ? colors?.bg2 : colors?.bg1,
                                borderRadius: 5, padding: 10, gap: 4,
                            }}
                        >
                            <Icon value='add' size='1.8em' color={colors?.blue} />
                            <div style={{ fontSize: '0.9em' }}>Blank</div>
                        </Column>
                    </motion.div>

                    {/* Template cards */}
                    {CALENDAR_TEMPLATES.map((tmpl, i) => (
                        <motion.div
                            key={tmpl.key}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.25, delay: 0.18 + i * 0.04 }}
                        >
                            <TemplateCard
                                template={tmpl}
                                colors={colors}
                                hovered={hoveredKey === tmpl.key}
                                onMouseEnter={() => setHoveredKey(tmpl.key)}
                                onMouseLeave={() => setHoveredKey(null)}
                                onClick={() => createFromTemplate(tmpl)}
                            />
                        </motion.div>
                    ))}
                </Row>

                {/* ── Hint ── */}
                {hoveredKey && hoveredKey !== '_blank' && (() => {
                    const tmpl = CALENDAR_TEMPLATES.find((t) => t.key === hoveredKey);
                    return tmpl ? (
                        <motion.div
                            key={tmpl.key}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.15 }}
                            style={{ fontSize: '0.78em', opacity: 0.45, textAlign: 'center', lineHeight: 1.5, maxWidth: 360 }}
                        >
                            {tmpl.description}
                        </motion.div>
                    ) : null;
                })()}

                {!hoveredKey && (
                    <span style={{ fontSize: '0.78em', opacity: 0.35, textAlign: 'center', lineHeight: 1.5 }}>
                        Hover a template for details
                    </span>
                )}
            </Column>
        </Column>
    );
};


const TemplateCard = ({ template, colors, hovered, onMouseEnter, onMouseLeave, onClick }) => {
    const shortLabel = useMemo(() => {
        return template.label
            .replace(/\bCalendar\b/i, '')
            .replace(/\bof\s+/i, '')
            .trim();
    }, [template.label]);

    return (
        <Column className='transition'
            onClick={onClick}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            style={{
                width: 120, alignItems: 'center', cursor: 'pointer',
                border: `1px solid ${colors?.bg3}`,
                background: hovered ? colors?.bg2 : colors?.bg1,
                borderRadius: 5, padding: 10, gap: 4,
            }}
        >
            <Icon value='calendar' size='1.8em' fillOnHover={true} selected={hovered} />
            <div style={{ fontSize: '0.9em', textAlign: 'center', lineHeight: 1.3 }}>{shortLabel}</div>
        </Column>
    );
};
