import React from "react";
import { DayCell } from "./DayCell";



const EMPTY_OBJECT = Object.freeze({ day: 1, month: 0, year: 0 });
const EMPTY_ARRAY = Object.freeze([]);


/**
 * ✅ Memoize WeekRow so it does not re-render on active date changes
 */
export const WeekRow = React.memo(function WeekRow({ week, getCellStyle, colors, layoutIndex, getEntityColor, eventsByAbsDay, seasonsByAbsDay, onCellContextMenu, onEventDrop, onChipDragStart, onChipEndDragStart, onChipContextMenu, compact, dense, heatmapIntensity, heatmapColor }) {
    return <tr>
        {week.days.map((cell) => (
            <DayCell
                key={cell.inMonth
                    ? (cell.intercalaryId
                        ? `ic-${cell.intercalaryId}-d${cell.dayOfMonth}`
                        : `m${cell.monthIndex}-d${cell.dayOfMonth}`)
                    : `e-${cell.monthIndex ?? cell.intercalaryId}-${cell.weekdayIndex}-${week.weekIndex}`
                }
                cell={cell}
                colors={colors}
                getCellStyle={getCellStyle}
                layoutIndex={layoutIndex}
                getEntityColor={getEntityColor}
                events={cell.inMonth && cell.absDay != null ? (eventsByAbsDay.get(cell.absDay) ?? EMPTY_ARRAY) : EMPTY_ARRAY}
                onCellContextMenu={onCellContextMenu}
                onEventDrop={onEventDrop}
                onChipDragStart={onChipDragStart}
                onChipEndDragStart={onChipEndDragStart}
                onChipContextMenu={onChipContextMenu}
                seasons={cell.inMonth && cell.absDay != null && seasonsByAbsDay ? (seasonsByAbsDay.get(cell.absDay) ?? EMPTY_ARRAY) : EMPTY_ARRAY}
                compact={compact}
                dense={dense}
                heatmapIntensity={heatmapIntensity}
                heatmapColor={heatmapColor}
            />
        ))}
    </tr>;
});
