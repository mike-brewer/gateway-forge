import React, { useCallback, useMemo } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { Column, GSpacer, Icon, Row } from '../../../common/dom'
import { useEntitiesStore } from '../../../stores/useEntitiesStore';
import { Input, ColorInput } from '../../../common/input';
import { toDisplayYear, fromDisplayYear, monthDaysWithAdjustments } from '../utils/structure';

function CalendarSettingsSection({ calendar, colors }) {
  

    const updateCalendar = useEntitiesStore.getState().update;


    // Simulate a range of years to compute a true average that incorporates
    // month adjustments (leap days, etc.) and intercalary adjustments.
    const avgDaysPerYear = useMemo(() => {
        if (!calendar?.data) return '';
        const months = calendar?.data?.months || [];
        const intercalary = calendar?.data?.intercalary || [];
        if (months.length === 0 && intercalary.length === 0) return '';

        const SAMPLE_YEARS = 100000; // covers very long-period cycles
        const startYear = calendar?.data?.startYear ?? 0;
        let totalDays = 0;

        for (let y = startYear; y < startYear + SAMPLE_YEARS; y++) {
            for (let mi = 0; mi < months.length; mi++) {
                const m = months[mi];
                const ctx = { calendar, year: y, month: m, monthIndex: mi };
                totalDays += monthDaysWithAdjustments(m, ctx);
            }
            for (const ic of intercalary) {
                const ctx = { calendar, year: y, month: ic, monthIndex: -1 };
                totalDays += monthDaysWithAdjustments(ic, ctx);
            }
        }

        const avg = totalDays / SAMPLE_YEARS;
        // Show up to 4 decimal places, but trim trailing zeros
        return avg % 1 === 0 ? String(avg) : parseFloat(avg.toFixed(4)).toString();
    }, [calendar]);



    const updateStartYear = useCallback((displayValue) => {
        if (isNaN(displayValue)) return;

        let newValue = fromDisplayYear(calendar, displayValue);
        if (newValue === null) {
            // Year 0 not allowed ” reset to current display value
            return toDisplayYear(calendar, calendar?.data?.startYear ?? 0);
        }

        if (!newValue && newValue !== 0) {
            newValue = 0;
        };


        if (newValue >= calendar?.data?.endYear) {
            newValue = calendar?.data?.endYear - 1;
        }
        updateCalendar(calendar?.id, { data: { ...calendar?.data, startYear: newValue } });
        return toDisplayYear(calendar, newValue);
    }, [calendar, updateCalendar, calendar?.data?.endYear]);

    const updateEndYear = useCallback((displayValue) => {
        if (isNaN(displayValue)) return;

        let newValue = fromDisplayYear(calendar, displayValue);
        if (newValue === null) {
            // Year 0 not allowed ” reset to current display value
            return toDisplayYear(calendar, calendar?.data?.endYear ?? 10000);
        }

        if (!newValue && newValue !== 0) {
            newValue = 0;
        };



        if (newValue <= calendar?.data?.startYear) {
            newValue = calendar?.data?.startYear + 1;
        }
        updateCalendar(calendar?.id, { data: { ...calendar?.data, endYear: newValue } });
        return toDisplayYear(calendar, newValue);
    }, [calendar, updateCalendar, calendar?.data?.startYear]);




    return <ControlSectionWrapper icon='settings' label='Settings' colors={colors}>
        <Column style={{margin: 10, gap: 5, fontSize: '0.9em'}}>
            <Row>
                <div>Absolute Start (Days)</div>
                <GSpacer />
                <Input type='number' placeholder='0' value={calendar?.data?.absoluteStart ?? ''} style={{width: 130, textAlign: 'center', padding: 0}}
                    onBlur={(newValue) => {
                        if (isNaN(newValue)) return;
                        updateCalendar(calendar?.id, { data: { ...calendar?.data, absoluteStart: newValue } });
                    }} min={0} />
            </Row>
            <Row>
                <div>Start Year</div>
                <GSpacer />
                <Input type='number' placeholder='0' value={toDisplayYear(calendar, calendar?.data?.startYear ?? 0)} style={{width: 130, textAlign: 'center', padding: 0}}
                    onBlur={updateStartYear} />
            </Row>
            <Row>
                <div>End Year</div>
                <GSpacer />
                <Input type='number' placeholder='0' value={toDisplayYear(calendar, calendar?.data?.endYear ?? 10000)} style={{width: 130, textAlign: 'center', padding: 0}}
                    onBlur={updateEndYear} />
            </Row>
            <Row>
                <div>Avg Days in Year</div>
                <GSpacer />
                <div style={{margin: '0px 5px'}}>{avgDaysPerYear}</div>
            </Row>
            <Row>
                <div>Use Year Zero</div>
                <GSpacer />
                <Icon value={calendar?.data?.useYearZero ? 'checked' : 'unchecked'} size='1.2em' onClick={() => {
                    updateCalendar(calendar?.id, { data: { ...calendar?.data, useYearZero: !calendar?.data?.useYearZero } });
                }} />
            </Row>

        </Column>
    </ControlSectionWrapper>
}

export default CalendarSettingsSection