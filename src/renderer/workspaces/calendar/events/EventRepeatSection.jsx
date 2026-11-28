import { useCallback } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom";
import { DateInput, Input, ToggleInput } from "../../../common/input";
import { fromUniversalAbs, toUniversalAbs } from "../utils/structure";
import { useMenuStore } from "../../../stores/useMenuStore";
import { capitalize, ID } from "../../../utils/helpers";

// ─── Default shape ─────────────────────────────────────────────────────────────

export const DEFAULT_REPEAT = {
    enabled: false,
    composite: 'AND',
    conditions: [],
    end: { type: 'never', count: 10, date: null },
    overrides: {},
};

export function getDefaultRepeat() {
    return JSON.parse(JSON.stringify(DEFAULT_REPEAT));
}

// ─── Condition type definitions ────────────────────────────────────────────────

// Calendar-aware patterns (evaluate against month/weekday/year position)
const CALENDAR_CONDITION_TYPES = [
    { label: 'Weekly',              type: 'weekly'               },
    { label: 'Monthly (same day)',  type: 'monthly_day'          },
    { label: 'Monthly (Nth wkday)',  type: 'monthly_nth_weekday'  },
    { label: 'Yearly (same day)',   type: 'yearly_day'           },
    { label: 'Yearly (Nth wkday)',   type: 'yearly_nth_weekday'   },
];

// Delta-based conditions (evaluate against days-since-start)
const DELTA_CONDITION_TYPES = [
    { label: 'Every N Days',  type: 'every'       },
    { label: 'After Day N',   type: 'after'        },
    { label: 'Before Day N',  type: 'before'       },
    { label: 'Divisible',     type: 'divisible'    },
    { label: 'On Days',       type: 'year_in'      },
    { label: 'Not On Days',   type: 'year_not_in'  },
    { label: 'Day Range',     type: 'year_range'   },
];

const CONDITION_TYPE_LABELS = {
    weekly:               'Weekly',
    monthly_day:          'Monthly',
    monthly_nth_weekday:  'Monthly Nth',
    yearly_day:           'Yearly',
    yearly_nth_weekday:   'Yearly Nth',
    every:                'Every',
    after:                'After',
    before:               'Before',
    divisible:            'Divisible',
    year_in:              'On Days',
    year_not_in:          'Not On Days',
    year_range:           'Day Range',
};

const NTH_OPTIONS = [
    { value: 1,  label: '1st' },
    { value: 2,  label: '2nd' },
    { value: 3,  label: '3rd' },
    { value: 4,  label: '4th' },
    { value: -1, label: 'Last' },
];

// Default field shapes when switching to a new type
const TYPE_DEFAULTS = {
    weekly:              { value: 1, weekday: 0 },
    monthly_day:         { value: 1 },
    monthly_nth_weekday: { value: 1, nth: 1, weekday: 0 },
    yearly_day:          { value: 1 },
    yearly_nth_weekday:  { value: 1, nth: 1, weekday: 0, months: [] },
    every:               { value: '', offset: '' },
    after:               { value: '' },
    before:              { value: '' },
    divisible:           { value: '', offset: '' },
    year_in:             { value: '' },
    year_not_in:         { value: '' },
    year_range:          { value: { start: '', end: '' } },
};

const END_TYPES = [
    { value: 'never',   label: 'Never'   },
    { value: 'after',   label: 'After'   },
    { value: 'on_date', label: 'On date' },
];

// ─── Main component ─────────────────────────────────────────────────────────────

export const EventRepeatSection = ({ value, onChange, colors, calendar, sectionStyle, labelStyle }) => {
    const repeat = value ?? DEFAULT_REPEAT;
    const end    = repeat.end ?? { type: 'never' };

    const setRepeat = useCallback((patch) => onChange({ ...repeat, ...patch }), [repeat, onChange]);
    const setEnd    = useCallback((patch) => onChange({ ...repeat, end: { ...end, ...patch } }), [repeat, end, onChange]);

    const toggleEnabled = useCallback((e) => {
        e.stopPropagation();
        setRepeat({ enabled: !repeat.enabled });
    }, [repeat.enabled, setRepeat]);

    const toggleComposite = useCallback(() => {
        const next = repeat.composite === 'AND' ? 'OR' : 'AND';
        setRepeat({ composite: next });
    }, [repeat.composite, setRepeat]);

    const addCondition = useCallback(() => {
        const conds = Array.isArray(repeat.conditions) ? repeat.conditions : [];
        setRepeat({
            conditions: [...conds, { id: `rc-${ID()}`, type: 'every', value: '', offset: '' }]
        });
    }, [repeat, setRepeat]);

    const updateCondition = useCallback((condId, patch) => {
        const conds = (repeat.conditions ?? []).map(c => c.id === condId ? { ...c, ...patch } : c);
        setRepeat({ conditions: conds });
    }, [repeat, setRepeat]);

    const deleteCondition = useCallback((condId) => {
        const conds = (repeat.conditions ?? []).filter(c => c.id !== condId);
        setRepeat({ conditions: conds });
    }, [repeat, setRepeat]);

    const conditions = Array.isArray(repeat.conditions) ? repeat.conditions : [];
    const condCount  = conditions.length;
    const summary    = !repeat.enabled
        ? 'Off'
        : condCount === 0
            ? 'No conditions'
            : condCount === 1
                ? (CONDITION_TYPE_LABELS[conditions[0].type] ?? conditions[0].type)
                : `${condCount} conditions`;

    const endLabel = END_TYPES.find(t => t.value === end.type)?.label ?? 'Never';

    return (
        <Column style={sectionStyle}>
            {/* ── Header ── */}
            <Row style={{ alignItems: 'center', gap: 6 }}>
                <Icon value='cycle' size='1.1em' selected={!!repeat.enabled} color={repeat.enabled ? colors?.blue : undefined} />
                <div style={labelStyle}>Repeat</div>
                <GSpacer />

                <ToggleInput value={repeat.enabled} onToggle={toggleEnabled} colors={colors} />
                
            </Row>

            {/* ── Config card (matches AdjustmentItem) ── */}
            {repeat.enabled && (
                <Column style={{ flexGrow: 1, padding: 3, borderRadius: 4, background: colors?.bg}}>

                    {/* Condition rows */}
                    <Column style={{ gap: 5, fontSize: '0.9em' }}>
                        {conditions.map((cond) => (
                            <RepeatConditionItem
                                key={cond.id}
                                condition={cond}
                                onUpdate={(patch) => updateCondition(cond.id, patch)}
                                onDelete={() => deleteCondition(cond.id)}
                                colors={colors}
                                calendar={calendar}
                            />
                        ))}
                    </Column>

                    {/* Footer: Join | Ends | Add */}
                    <Row style={{ gap: 8, padding: 5, background: colors?.bg2, alignItems: 'center', marginTop: 5 }}>
                        <div style={{ marginLeft: 5 }}>Join</div>
                        <Icon
                            label={repeat.composite ?? 'AND'}
                            bg={colors?.bg1} hvBg={colors?.bg3}
                            style={{ borderRadius: 3, padding: '0px 5px' }}
                            labelMarginLeft={0}
                            title="How to combine multiple conditions"
                            onClick={toggleComposite}
                        />

                        <GSpacer />
                        <div style={{ borderRight: `1px solid ${colors?.bg}`, height: 20 }} />

                        <div>Ends</div>
                        <Icon
                            value='down' flip={true}
                            label={endLabel}
                            bg={colors?.bg1} hvBg={colors?.bg3}
                            style={{ borderRadius: 3 }}
                            onClick={(e) => {
                                e.stopPropagation();
                                const openMenu  = useMenuStore.getState().openRoot;
                                const closeMenu = useMenuStore.getState().closeGroup;
                                openMenu('repeat-end-menu', {
                                    type: 'custom-menu',
                                    position: { x: e.clientX, y: e.clientY },
                                    sections: [{ options: END_TYPES.map(t => ({
                                        label: t.label,
                                        action: () => { setEnd({ type: t.value }); closeMenu('repeat-end-menu'); }
                                    })) }]
                                });
                            }}
                        />
                        {end.type === 'after' && <>
                            <Input
                                type='number'
                                value={end.count ?? 10}
                                onBlur={(v) => setEnd({ count: Math.max(1, parseInt(v) || 1) })}
                                colors={colors}
                                style={{ width: 44, textAlign: 'center', padding: 0 }}
                            />
                            <span style={{ fontSize: '0.85em', color: colors?.text_dark }}>occurrences</span>
                        </>}
                        {end.type === 'on_date' && (
                            <EndDatePicker
                                value={end.date}
                                onChange={(d) => setEnd({ date: d })}
                                calendar={calendar}
                                colors={colors}
                            />
                        )}

                        <div style={{ borderRight: `1px solid ${colors?.bg}`, height: 20 }} />
                        <Icon value='add' size='1.2em' onClick={addCondition} title='Add condition' />
                    </Row>

                </Column>
            )}
        </Column>
    );
};

// ─── RepeatConditionItem ───────────────────────────────────────────────────────

const RepeatConditionItem = ({ condition, onUpdate, onDelete, colors, calendar }) => {
    const type = condition?.type || 'every';

    const weekdays = Array.isArray(calendar?.data?.weekdays) ? calendar.data.weekdays : [];
    const months   = Array.isArray(calendar?.data?.months)   ? calendar.data.months   : [];

    const weekdayOptions = weekdays.length
        ? weekdays.map((w, i) => ({ value: i, label: w.name || `Weekday ${i + 1}` }))
        : [0,1,2,3,4,5,6].map(i => ({ value: i, label: `Day ${i + 1}` }));

    const openPillMenu = useCallback((e, menuKey, options, onSelect) => {
        e.stopPropagation();
        const openMenu  = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu(menuKey, {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: options.map(opt => ({
                label: opt.label,
                action: () => { onSelect(opt.value); closeMenu(menuKey); }
            })) }]
        });
    }, []);

    const selectType = useCallback((e) => {
        const openMenu  = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('repeat-condition-type-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                {
                    bottomBorder: true,
                    options: CALENDAR_CONDITION_TYPES.map(({ label, type: t }) => ({
                        label,
                        action: () => {
                            onUpdate({ type: t, ...(TYPE_DEFAULTS[t] ?? {}) });
                            closeMenu('repeat-condition-type-menu');
                        }
                    }))
                },
                {
                    options: DELTA_CONDITION_TYPES.map(({ label, type: t }) => ({
                        label,
                        action: () => {
                            onUpdate({ type: t, ...(TYPE_DEFAULTS[t] ?? {}) });
                            closeMenu('repeat-condition-type-menu');
                        }
                    }))
                }
            ]
        });
    }, [onUpdate]);

    const typeLabel     = CONDITION_TYPE_LABELS[type] ?? capitalize(type);
    const weekdayLabel  = weekdayOptions[condition?.weekday ?? 0]?.label ?? 'Weekday';
    const nthLabel      = NTH_OPTIONS.find(o => o.value === (condition?.nth ?? 1))?.label ?? '1st';
    const intervalLabel = Number(condition?.value) > 1 ? condition.value : null;

    return (
        <Row style={{ flexWrap: 'wrap', gap: 4 }}>
            <GSpacer />

            {/* Type selector pill */}
            <Icon
                value='down' flip={true}
                label={typeLabel}
                bg={colors?.bg2} hvBg={colors?.bg3}
                style={{ borderRadius: 3 }}
                onClick={selectType}
            />

            {/* ── Calendar-aware types ── */}

            {type === 'weekly' && <>
                {/* Every [N] weeks on [Weekday] */}
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>every</span>
                <Input type='number' placeholder='N' value={condition?.value ?? 1}
                    onBlur={(v) => onUpdate({ value: Math.max(1, parseInt(v) || 1) })}
                    colors={colors} style={{ width: 44, textAlign: 'center', padding: 0 }} />
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>wks on</span>
                <Icon value='down' flip={true} label={weekdayLabel}
                    bg={colors?.bg2} hvBg={colors?.bg3} style={{ borderRadius: 3 }}
                    onClick={(e) => openPillMenu(e, 'repeat-weekday-menu', weekdayOptions, (v) => onUpdate({ weekday: v }))} />
            </>}

            {type === 'monthly_day' && <>
                {/* Every [N] months */}
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>every</span>
                <Input type='number' placeholder='N' value={condition?.value ?? 1}
                    onBlur={(v) => onUpdate({ value: Math.max(1, parseInt(v) || 1) })}
                    colors={colors} style={{ width: 44, textAlign: 'center', padding: 0 }} />
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>mo</span>
            </>}

            {type === 'monthly_nth_weekday' && <>
                {/* Every [N] months, [Nth] [Weekday] */}
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>every</span>
                <Input type='number' placeholder='N' value={condition?.value ?? 1}
                    onBlur={(v) => onUpdate({ value: Math.max(1, parseInt(v) || 1) })}
                    colors={colors} style={{ width: 44, textAlign: 'center', padding: 0 }} />
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>mo,</span>
                <Icon value='down' flip={true} label={nthLabel}
                    bg={colors?.bg2} hvBg={colors?.bg3} style={{ borderRadius: 3 }}
                    onClick={(e) => openPillMenu(e, 'repeat-nth-menu', NTH_OPTIONS, (v) => onUpdate({ nth: v }))} />
                <Icon value='down' flip={true} label={weekdayLabel}
                    bg={colors?.bg2} hvBg={colors?.bg3} style={{ borderRadius: 3 }}
                    onClick={(e) => openPillMenu(e, 'repeat-weekday-menu', weekdayOptions, (v) => onUpdate({ weekday: v }))} />
            </>}

            {type === 'yearly_day' && <>
                {/* Every [N] years */}
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>every</span>
                <Input type='number' placeholder='N' value={condition?.value ?? 1}
                    onBlur={(v) => onUpdate({ value: Math.max(1, parseInt(v) || 1) })}
                    colors={colors} style={{ width: 44, textAlign: 'center', padding: 0 }} />
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>yr</span>
            </>}

            {type === 'yearly_nth_weekday' && <>
                {/* Every [N] years, [Nth] [Weekday] of [Months] */}
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>every</span>
                <Input type='number' placeholder='N' value={condition?.value ?? 1}
                    onBlur={(v) => onUpdate({ value: Math.max(1, parseInt(v) || 1) })}
                    colors={colors} style={{ width: 44, textAlign: 'center', padding: 0 }} />
                <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>yr,</span>
                <Icon value='down' flip={true} label={nthLabel}
                    bg={colors?.bg2} hvBg={colors?.bg3} style={{ borderRadius: 3 }}
                    onClick={(e) => openPillMenu(e, 'repeat-nth-menu', NTH_OPTIONS, (v) => onUpdate({ nth: v }))} />
                <Icon value='down' flip={true} label={weekdayLabel}
                    bg={colors?.bg2} hvBg={colors?.bg3} style={{ borderRadius: 3 }}
                    onClick={(e) => openPillMenu(e, 'repeat-weekday-menu', weekdayOptions, (v) => onUpdate({ weekday: v }))} />
                {months.length > 0 && <>
                    <span style={{ fontSize: '0.85em', color: colors?.text_dark, alignSelf: 'center' }}>of</span>

                    {/* Selected month chips — click to remove */}
                    {(condition?.months ?? []).map((mi) => {
                        const m = months[mi];
                        if (!m) return null;
                        return (
                            <Row key={mi} style={{
                                alignItems: 'center', gap: 2,
                                padding: '1px 5px', borderRadius: 3,
                                background: colors?.bg3,
                                color: colors?.text,
                                fontSize: '0.82em', fontWeight: 600,
                                cursor: 'pointer', userSelect: 'none',
                            }}
                                onClick={() => onUpdate({ months: (condition.months ?? []).filter(x => x !== mi) })}
                                title={`Remove ${m.name}`}
                            >
                                {m.name}
                                <Icon value='close' size='0.75em' color={colors?.text_dark} style={{ marginLeft: 1 }} />
                            </Row>
                        );
                    })}

                    {/* Dropdown to add a month */}
                    {(condition?.months ?? []).length < months.length && (
                        <Icon
                            value='add' size='1em'
                            bg={colors?.bg2} hvBg={colors?.bg3}
                            style={{ borderRadius: 3, padding: '1px 4px' }}
                            title='Add month'
                            onClick={(e) => {
                                e.stopPropagation();
                                const selected = condition?.months ?? [];
                                const unselected = months
                                    .map((m, i) => ({ label: m.name, value: i }))
                                    .filter(opt => !selected.includes(opt.value));
                                const openMenu  = useMenuStore.getState().openRoot;
                                const closeMenu = useMenuStore.getState().closeGroup;
                                openMenu('repeat-months-menu', {
                                    type: 'custom-menu',
                                    position: { x: e.clientX, y: e.clientY },
                                    sections: [{ options: unselected.map(opt => ({
                                        label: opt.label,
                                        action: () => {
                                            onUpdate({ months: [...selected, opt.value].sort((a, b) => a - b) });
                                            closeMenu('repeat-months-menu');
                                        },
                                    })) }],
                                });
                            }}
                        />
                    )}
                </>}
            </>}

            {/* ── Delta-based types ── */}

            {['every', 'after', 'before'].includes(type) && (
                <Input type='number' placeholder='N' value={condition?.value ?? ''}
                    onBlur={(v) => onUpdate({ value: v })}
                    colors={colors} style={{ width: 80, textAlign: 'center', marginLeft: 8, padding: 0 }} />
            )}

            {['divisible', 'year_in', 'year_not_in'].includes(type) && (
                <Input placeholder='N1, N2, ...' value={condition?.value ?? ''}
                    onBlur={(v) => onUpdate({ value: v })}
                    colors={colors} style={{ width: 120, textAlign: 'center', marginLeft: 8, padding: 0 }} />
            )}

            {['divisible', 'every'].includes(type) && (
                <Input type='number' placeholder='Offset' value={condition?.offset ?? ''}
                    onBlur={(v) => onUpdate({ offset: v })}
                    colors={colors} style={{ width: 70, textAlign: 'center', marginLeft: 8, padding: 0 }} />
            )}

            {type === 'year_range' && <>
                <Input type='number' placeholder='Start' value={condition?.value?.start ?? ''}
                    onBlur={(v) => onUpdate({ value: { ...condition.value, start: v } })}
                    colors={colors} style={{ width: 80, textAlign: 'center', marginLeft: 8 }} />
                <div style={{ margin: '0 4px' }}>–</div>
                <Input type='number' placeholder='End' value={condition?.value?.end ?? ''}
                    onBlur={(v) => onUpdate({ value: { ...condition.value, end: v } })}
                    colors={colors} style={{ width: 80, textAlign: 'center' }} />
            </>}

            <Icon value='delete' size='1.2em' onClick={onDelete} hvColor={colors?.red} style={{ marginLeft: 6 }} />
        </Row>
    );
};

// ─── End-date picker ───────────────────────────────────────────────────────────

const EndDatePicker = ({ value, onChange, calendar, colors }) => {
    const displayDate = value?.abs != null
        ? { ...value, ...fromUniversalAbs(calendar, value.abs) }
        : value;

    const onUpdate = useCallback((patch) => {
        const newDate = { ...(value || {}), ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 }),
        });
        onChange({ ...newDate, abs: newAbs });
    }, [value, calendar, onChange]);

    return (
        <DateInput
            value={displayDate}
            onUpdate={onUpdate}
            colors={colors}
            calendar={calendar}
        />
    );
};
