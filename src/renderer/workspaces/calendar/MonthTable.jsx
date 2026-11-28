import React, { useCallback, useMemo } from "react";
import { Column, Row } from "../../common/dom";
import { WeekdayHeader } from "./WeekdayHeader";
import { WeekRow } from "./WeekRow";
import { useMenuStore } from "../../stores/useMenuStore";
import { useCreateEvent } from "./utils/hooks";




const tableStyle = { borderCollapse: "separate", borderSpacing: 0, margin: 0 };

const monthContainerStyle = { overflow: "auto hidden", scrollbarWidth: "thin" };
const monthHeaderStyle = { fontSize: "1.5em", fontWeight: 700, padding: "10px 20px" };
const compactHeaderStyle = { fontSize: "0.9em", fontWeight: 600, padding: "4px 10px" };
const denseHeaderStyle = { fontSize: "0.7em", fontWeight: 600, padding: "3px 8px" };


/**
 * ✅ Memoize MonthTable so day/month changes do not re-render it
 * (unless month / weekdays / colors / layoutIndex actually change)
 */
export const MonthTable = React.memo(function MonthTable({ month, weekdays, colors, layoutIndex, getEntityColor, eventsByAbsDay, seasonsByAbsDay, onCellContextMenu, onEventDrop, onChipDragStart, onChipEndDragStart, onChipContextMenu, compact, dense, heatmapIntensity, heatmapColor }) {
    const headerStyle = useMemo(() => ({ 
        ...(dense ? denseHeaderStyle : compact ? compactHeaderStyle : monthHeaderStyle), background: colors?.bg2 
    }), [colors?.bg2, compact, dense]);

    const getCellStyle = useCallback((inMonth, isActive) => ({
        minHeight: dense ? 22 : compact ? 28 : 120,
        minWidth: dense ? 22 : compact ? 28 : 100,
        borderRadius: 0,
        flexGrow: 1,
        background: inMonth ? (isActive ? colors?.bg2 : colors?.bg1) : "transparent",
        border: inMonth ? `1px solid ${isActive ? colors?.bg3 : colors?.bg1}` : "none",
        opacity: inMonth ? 1 : 0.25,
        userSelect: "none",
        cursor: inMonth ? "pointer" : "default",
        overflow: 'hidden'
    }), [colors, compact, dense]);


    


    return <Column style={{ borderRadius: dense ? 5 : 8, overflow: "hidden", flexShrink: 0, border: `${dense ? 1 : 2}px solid ${colors?.bg2}` }}>
        <Row style={headerStyle}>
            {month?.name}
            {month?.adjusted && <span style={{ fontSize: '0.55em', fontWeight: 400, marginLeft: 8, opacity: 0.7 }} title={`Base: ${month.baseDays} → Adjusted: ${month.daysInMonth}`}>
                ({month.baseDays} → {month.daysInMonth} days)
            </span>}
        </Row>

        <Column style={monthContainerStyle}>
            <table style={tableStyle}>
                <thead>
                    <tr>
                        {weekdays.map((w) => 
                            <WeekdayHeader key={w.id} weekday={w} colors={colors} compact={compact} dense={dense} />
                        )}
                    </tr>
                </thead>

                <tbody>
                {month?.weeks?.map((wk) => 
                    <WeekRow
                        key={`${month.monthId}-wk-${wk.weekIndex}`}
                        week={wk}
                        getCellStyle={getCellStyle}
                        colors={colors}
                        layoutIndex={layoutIndex}
                        getEntityColor={getEntityColor}
                        eventsByAbsDay={eventsByAbsDay}
                        seasonsByAbsDay={seasonsByAbsDay}
                        onCellContextMenu={onCellContextMenu}
                        onEventDrop={onEventDrop}
                        onChipDragStart={onChipDragStart}
                        onChipEndDragStart={onChipEndDragStart}
                        onChipContextMenu={onChipContextMenu}
                        compact={compact}
                        dense={dense}
                        heatmapIntensity={heatmapIntensity}
                        heatmapColor={heatmapColor}
                    />
                )}
                </tbody>
            </table>
        </Column>
    </Column>
  
});






/**
 * Renders an intercalary period (non-month days) using the same grid structure as MonthTable.
 */
export const IntercalaryTable = React.memo(function IntercalaryTable({ segment, weekdays, colors, layoutIndex, getEntityColor, eventsByAbsDay, seasonsByAbsDay, onCellContextMenu, onEventDrop, onChipDragStart, onChipEndDragStart, onChipContextMenu, compact, dense, heatmapIntensity, heatmapColor }) {
    const headerStyle = useMemo(() => ({
        ...(dense ? denseHeaderStyle : compact ? compactHeaderStyle : monthHeaderStyle), background: colors?.bg2, fontStyle: 'italic', alignItems: 'center'
    }), [colors?.bg2, compact, dense]);

    const getCellStyle = useCallback((inMonth, isActive) => ({
        minHeight: dense ? 22 : compact ? 28 : 120,
        minWidth: dense ? 22 : compact ? 28 : 100,
        borderRadius: 0,
        flexGrow: 1,
        background: inMonth ? (isActive ? colors?.bg2 : colors?.bg1) : "transparent",
        border: inMonth ? `1px solid ${isActive ? colors?.bg3 : colors?.bg1}` : "none",
        opacity: inMonth ? 1 : 0.25,
        userSelect: "none",
        cursor: inMonth ? "pointer" : "default",
        overflow: 'hidden'
    }), [colors, compact, dense]);


    return <Column style={{ borderRadius: dense ? 5 : 8, overflow: 'hidden', flexShrink: 0, border: `${dense ? 1 : 2}px dashed ${colors?.bg2}` }}>
        <Row style={headerStyle}>
            <div style={{marginRight: 8, opacity: 0.7}}>✦</div>
            {segment?.name}
            {segment?.adjusted && <span style={{ fontSize: '0.55em', fontWeight: 400, marginLeft: 8, opacity: 0.7 }} title={`Base: ${segment.baseDays} → Adjusted: ${segment.daysInPeriod}`}>
                ({segment.baseDays} → {segment.daysInPeriod} days)
            </span>}
            {!segment?.adjusted && !dense && <div style={{marginLeft: 8, fontSize: '0.75em', opacity: 0.6}}>({segment?.daysInPeriod} {segment?.daysInPeriod === 1 ? 'day' : 'days'})</div>}
            {!dense && !segment?.skipWeekdays && (
                <div style={{marginLeft: 10, fontSize: '0.7em', padding: '1px 6px', borderRadius: 3, background: (colors?.blue ?? '#4a9eff') + '33', color: colors?.blue}}>Wrap</div>
            )}
        </Row>

        <Column style={monthContainerStyle}>
            <table style={tableStyle}>
                <thead>
                    <tr>
                        {weekdays.map((w) =>
                            <WeekdayHeader key={w.id} weekday={w} colors={colors} compact={compact} dense={dense} />
                        )}
                    </tr>
                </thead>
                <tbody>
                    {segment?.weeks?.map((wk) =>
                        <WeekRow
                            key={`${segment.intercalaryId}-wk-${wk.weekIndex}`}
                            week={wk}
                            getCellStyle={getCellStyle}
                            colors={colors}
                            layoutIndex={layoutIndex}
                            getEntityColor={getEntityColor}
                            eventsByAbsDay={eventsByAbsDay}
                            seasonsByAbsDay={seasonsByAbsDay}
                            onCellContextMenu={onCellContextMenu}
                            onEventDrop={onEventDrop}
                            onChipDragStart={onChipDragStart}
                            onChipEndDragStart={onChipEndDragStart}
                            onChipContextMenu={onChipContextMenu}
                            compact={compact}
                            dense={dense}
                            heatmapIntensity={heatmapIntensity}
                            heatmapColor={heatmapColor}
                        />
                    )}
                </tbody>
            </table>
        </Column>
    </Column>
});
