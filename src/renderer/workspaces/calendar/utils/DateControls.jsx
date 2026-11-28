import React, { useCallback, useMemo } from "react";
import { useStateStore } from "../../../stores/useStateStore";
import { monthDaysWithAdjustments, toDisplayYear, fromDisplayYear, clampYear, toAbsoluteDate, toDateObject, clampAbs } from "./structure";
import { Icon, Row } from "../../../common/dom";
import { Input } from "../../../common/input";
import { useMenuStore } from "../../../stores/useMenuStore";


const EMPTY_OBJECT = Object.freeze({
    day: 1,
    month: 0,
    year: 0
});



export const DateControls = React.memo(function DateControls({ calendar, colors, layoutIndex }) {
    const updateLayout = useStateStore((s) => s.updateLayout);
    const date = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date ?? EMPTY_OBJECT);

    const months = useMemo(() => calendar?.data?.months || [], [calendar?.data?.months]);
    const intercalary = useMemo(() => calendar?.data?.intercalary || [], [calendar?.data?.intercalary]);

    // Ordered segments mirroring buildYearView: start ICs → months + trailing ICs → end ICs
    const segments = useMemo(() => {
        const result = [];
        for (const ic of intercalary) {
            if ((ic.afterMonthId ?? null) === 'start') result.push({ segType: 'intercalary', item: ic });
        }
        for (let mi = 0; mi < months.length; mi++) {
            result.push({ segType: 'month', item: months[mi], monthIndex: mi });
            for (const ic of intercalary) {
                if (ic.afterMonthId === months[mi].id) result.push({ segType: 'intercalary', item: ic });
            }
        }
        for (const ic of intercalary) {
            if ((ic.afterMonthId ?? null) === null) result.push({ segType: 'intercalary', item: ic });
        }
        return result;
    }, [months, intercalary]);

    // Label for the currently selected segment
    const segmentLabel = useMemo(() => {
        if (date?.intercalaryId) {
            const ic = intercalary.find(ic => ic.id === date.intercalaryId);
            return ic ? `✦ ${ic.name}` : '✦ ???';
        }
        return months[date?.month ?? 0]?.name ?? '???';
    }, [date?.intercalaryId, date?.month, intercalary, months]);

    // Number of days in the active segment (for the day picker)
    const daysInSegment = useMemo(() => {
        if (date?.intercalaryId) {
            const ic = intercalary.find(ic => ic.id === date.intercalaryId);
            if (!ic) return 1;
            return monthDaysWithAdjustments(ic, { calendar, year: date?.year ?? 0, month: ic, monthIndex: -1 });
        }
        const m = months[date?.month ?? 0];
        return monthDaysWithAdjustments(m ?? {}, { calendar, year: date?.year ?? 0, month: m, monthIndex: date?.month ?? 0 });
    }, [date?.intercalaryId, date?.month, date?.year, intercalary, months, calendar]);

    // Segment picker — offers months and intercalary in calendar order
    const selectSegment = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('segment-select-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: segments.map(seg => ({
                label: seg.segType === 'intercalary' ? `✦ ${seg.item.name}` : seg.item.name,
                value: seg
            })),
            onSelect: (item) => {
                const seg = item.value;
                const cur = useStateStore.getState().state?.layouts?.[layoutIndex]?.date ?? EMPTY_OBJECT;
                if (seg.segType === 'intercalary') {
                    updateLayout(layoutIndex, { date: { year: cur.year ?? 0, day: cur.day ?? 1, intercalaryId: seg.item.id } });
                } else {
                    updateLayout(layoutIndex, { date: { year: cur.year ?? 0, day: cur.day ?? 1, month: seg.monthIndex } });
                }
            }
        });
    }, [segments, layoutIndex, updateLayout]);

    const selectDateDay = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const dayOptions = Array.from({ length: daysInSegment }, (_, i) => ({ label: String(i + 1), value: i + 1 }));
        openMenu('day-select-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: dayOptions,
            onSelect: (item) => {
                const cur = useStateStore.getState().state?.layouts?.[layoutIndex]?.date ?? EMPTY_OBJECT;
                updateLayout(layoutIndex, { date: { ...cur, day: item.value } });
            }
        });
    }, [daysInSegment, layoutIndex, updateLayout]);

    const stepDate = useCallback((direction, e) => {
        e.preventDefault();
        const d = date;
        const btn = e.button; // 0=left, 1=middle, 2=right

        if (btn === 0) {
            // +/- 1 day
            const abs = toAbsoluteDate(calendar, d) ?? 0;
            const next = clampAbs(calendar, abs + direction);
            const result = toDateObject(calendar, next);
            updateLayout(layoutIndex, { date: { day: result.day, month: result.month ?? 0, year: result.year, intercalaryId: result.intercalaryId } });
        } else if (btn === 2) {
            // +/- 1 month
            const totalMonths = months.length || 1;
            let m = (d.month ?? 0) + direction;
            let y = d.year ?? 0;
            while (m < 0) { m += totalMonths; y--; }
            while (m >= totalMonths) { m -= totalMonths; y++; }
            y = clampYear(calendar, y);
            const maxDay = monthDaysWithAdjustments(months[m] ?? {}, { calendar, year: y, month: months[m], monthIndex: m });
            updateLayout(layoutIndex, { date: { day: Math.min(d.day ?? 1, maxDay), month: m, year: y } });
        } else if (btn === 1) {
            // +/- 1 year
            const y = clampYear(calendar, (d.year ?? 0) + direction);
            const maxDay = monthDaysWithAdjustments(months[d.month ?? 0] ?? {}, { calendar, year: y, month: months[d.month ?? 0], monthIndex: d.month ?? 0 });
            updateLayout(layoutIndex, { date: { ...d, year: y, day: Math.min(d.day ?? 1, maxDay) } });
        }
    }, [date, calendar, months, layoutIndex, updateLayout]);

    const onStepLeft = useCallback((e) => stepDate(-1, e), [stepDate]);
    const onStepRight = useCallback((e) => stepDate(1, e), [stepDate]);

    return <Row style={{gap: 5, zIndex: 10}}>
        {calendar && <>
            <Row style={{borderRadius: 5, overflow: 'hidden', flexShrink: 0, pointerEvents: 'all', gap: 2}}>
                <Icon label={date?.day ?? '1'} style={{padding: '0px 15px', borderRight: `2px solid transparent`}} bg={colors?.bg2} hvBg={colors?.bg3} labelMarginLeft={0} onClick={selectDateDay} color={colors?.text} />
                <Icon label={segmentLabel} style={{padding: '0px 15px', borderRight: `2px solid transparent`}} bg={colors?.bg2} hvBg={colors?.bg3} labelMarginLeft={0}
                    onClick={selectSegment} color={colors?.text} />
                <Input type='number' placeholder='Year' value={toDisplayYear(calendar, date?.year ?? 0)} onBlur={(newValue) => {
                        const internalYear = fromDisplayYear(calendar, newValue);
                        if (internalYear === null) return toDisplayYear(calendar, date?.year ?? 0);
                        const clamped = clampYear(calendar, internalYear);
                        updateLayout(layoutIndex, { date: { ...date, year: clamped } });
                        return toDisplayYear(calendar, clamped);
                    }}
                    colors={colors} style={{width: 120, textAlign: 'center', borderRadius: 0, border: 'none', background: colors?.bg2}} />
            </Row>

            <Row style={{borderRadius: 5, overflow: 'hidden', flexShrink: 0, pointerEvents: 'all', gap: 2}}
                onContextMenu={(e) => e.preventDefault()}>
                <Icon value='left' style={{padding: 5}} hvBg={colors?.bg3} onMouseDown={onStepLeft} bg={colors?.bg2} />
                <Icon value='right' style={{padding: 5}} hvBg={colors?.bg3} onMouseDown={onStepRight} bg={colors?.bg2} />
            </Row>
        </>}

        {!calendar && <Row style={{borderRadius: 5, overflow: 'hidden', flexShrink: 0, pointerEvents: 'all', gap: 5, background: colors?.bg2, alignItems: 'center'}}>
            <Icon value='warning' size='1.2em' fillOnHover={true} color={colors?.yellow} hvColor={colors?.yellow} style={{padding: 5}} hvBg={colors?.bg3} title="No Calendar Selected - Go to Calendar Workspace" />
        </Row>}
    </Row>
})