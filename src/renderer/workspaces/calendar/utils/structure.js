import { useMemo, useState, useEffect, useRef } from "react";






function toInt(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}


export function monthDaysWithAdjustments(month, ctx) {
    let baseDays = toInt(month.days, 0);
    const mode = month.applyAdjustmentsMode || "stack";
    const adjustments = Array.isArray(month.adjustments) ? month.adjustments : [];

    // Ensure deterministic order (important for mode="first").
    // Use explicit priority if set, otherwise preserve array order (index).
    const sorted = adjustments
        .map((a, i) => ({ ...a, _index: i }))
        .sort((a, b) => {
            const pa = toInt(a.priority, null);
            const pb = toInt(b.priority, null);
            // If neither has an explicit priority, preserve original array order
            if (pa === null && pb === null) return a._index - b._index;
            // Items without priority sort after those with priority
            if (pa === null) return 1;
            if (pb === null) return -1;
            return pa - pb;
        });

    if (mode === "first") {
        for (const adj of sorted) {
            if (adjustmentMatches(adj, ctx)) {
                return applyEffectToMonthDays(baseDays, adj.effect, ctx);
            }
        }
        return baseDays;
    }

    // stack
    let days = baseDays;
    for (const adj of sorted) {
        if (adjustmentMatches(adj, ctx)) {
            days = applyEffectToMonthDays(days, adj.effect, ctx);
        }
    }
    return days;
}


function adjustmentMatches(adj, ctx) {
    const conditions = Array.isArray(adj.conditions) ? adj.conditions : [];
    if (conditions.length === 0) return true;

    // Use adj.composite as the default join mode (set by the UI toggle),
    // but allow per-condition overrides via c.join if present.
    const defaultJoin = (adj.composite || "AND").toUpperCase();

    let result = evalCondition(conditions[0], ctx);

    for (let i = 1; i < conditions.length; i++) {
        const c = conditions[i];
        const join = (c.join || defaultJoin).toUpperCase();
        const next = evalCondition(c, ctx);

        if (join === "OR") result = result || next;
        else result = result && next;
    }
    return result;
}




function evalCondition(cond, ctx) {
    if (!cond) return false;
    const displayYear = toDisplayYear(ctx?.calendar, ctx?.year ?? 0);
    

    // TODO: rework with actual structure of conditions and effects


    if (cond?.type === "every") {
        const interval = toInt(cond?.value, 0);
        const offset = toInt(cond?.offset, 0);
        if (!interval) return false;
        return ((displayYear - offset) % interval) === 0;
    };

    if (cond?.type === 'after') {
        const year = toInt(cond?.value, 0);
        return displayYear > year;
    };

    if (cond?.type === 'before') {
        const year = toInt(cond?.value, 0);
        return displayYear < year;
    };

    if (cond?.type === 'divisible') {
        // cond.value is a string to be read from left-to-right
        // like 400, -100, 4 for the Gregorian leap year rules
        // it will stop reading once it finds a match, and negative means return false on match instead of true
        const offset = toInt(cond?.offset, 0);
        const parts = String(cond?.value || '').split(',').map(s => s.trim()).filter(s => s.length > 0);
        for (const part of parts) {
            const n = toInt(part, null);
            if (n === null || n === 0) continue;
            if (((displayYear - offset) % Math.abs(n)) === 0) {
                return n > 0;
            }
        }
        return false;
    };

    if (cond?.type === 'year_in') {
        const years = String(cond?.value || '').split(',').map(s => toInt(s.trim(), null)).filter(n => n !== null);
        return years.includes(displayYear);
    };

    if (cond?.type === 'year_not_in') {
        const years = String(cond?.value || '').split(',').map(s => toInt(s.trim(), null)).filter(n => n !== null);
        return !years.includes(displayYear);
    };

    if (cond?.type === 'year_range') {
        const start = toInt(cond?.value?.start, null);
        const end = toInt(cond?.value?.end, null);
        if (start !== null && end !== null) {
            return displayYear >= start && displayYear <= end;
        } else if (start !== null) {
            return displayYear >= start;
        } else if (end !== null) {
            return displayYear <= end;
        }
        return false;
    };

    // TODO: weekday/cycle/drift/era kinds later
    return false;
};


function applyEffectToMonthDays(currentDays, effect, ctx) {
    if (!effect) return currentDays;

    return currentDays + toInt(effect?.days, 0);
};




export function buildYearView(calendar, year, startWeekdayIndex = 0) {
    const weekdays = Array.isArray(calendar?.data?.weekdays) ? calendar.data.weekdays : [];
    const weekLen = weekdays.length || 7;

    const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];

    const absYearStart = getDaysFromStartYear(calendar, year); // uses your cache
    let runningAbsDay = absYearStart;

    let runningWeekday = ((startWeekdayIndex % weekLen) + weekLen) % weekLen;

    const intercalary = Array.isArray(calendar?.data?.intercalary) ? calendar.data.intercalary : [];

    const out = {
        year,
        months: [],
        segments: []
    };

    // Insert intercalary segments whose afterMonthId matches the given marker
    const flushIntercalary = (afterMonthId) => {
        for (const ic of intercalary) {
            const icAfter = ic.afterMonthId ?? null;
            if (icAfter !== afterMonthId) continue;

            const ctx = { calendar, year, month: ic, monthIndex: -1 };
            const daysInPeriod = monthDaysWithAdjustments(ic, ctx);

            // Adjustments may reduce this period to 0 days — skip the segment entirely.
            if (daysInPeriod <= 0) continue;

            // skipWeekdays = true means this intercalary period is "outside time":
            // its days don't advance the weekday counter for subsequent months,
            // and its own grid is displayed starting from weekday column 0.
            const skipWeekdays = ic.skipWeekdays ?? false;

            const baseDays = toInt(ic.days, 0);

            const icModel = buildIntercalaryGrid({
                year, ic, daysInPeriod, baseDays, weekdays,
                startWeekdayIndex: skipWeekdays ? 0 : runningWeekday,
                wrapWeekdays: skipWeekdays ? false : (calendar?.data?.wrapWeekdays ?? false),
                absDayStart: runningAbsDay, calendar
            });

            out.segments.push({ segmentType: 'intercalary', ...icModel, skipWeekdays });

            // Only advance the weekday counter when participating in the week cycle.
            if (!skipWeekdays) {
                runningWeekday = (runningWeekday + daysInPeriod) % weekLen;
            }
            runningAbsDay += daysInPeriod;
        }
    };

    // Intercalary at the start of the year
    flushIntercalary('start');

    for (let monthIndex = 0; monthIndex < months.length; monthIndex++) {
        const month = months[monthIndex];

        const ctx = { calendar, year, month, monthIndex };

        const daysInMonth = monthDaysWithAdjustments(month, ctx);

        const monthModel = buildMonthGrid({
            year,
            month,
            monthIndex,
            daysInMonth,
            baseDays: toInt(month.days, 0),
            weekdays,
            startWeekdayIndex: runningWeekday,
            wrapWeekdays: calendar?.data?.wrapWeekdays ?? false,
            absDayStart: runningAbsDay,
            calendar
        });

        out.months.push(monthModel);
        out.segments.push({ segmentType: 'month', ...monthModel });

        // advance running weekday and absolute day by this month's count
        runningWeekday = (runningWeekday + daysInMonth) % weekLen;
        runningAbsDay += daysInMonth;

        // Intercalary after this month
        flushIntercalary(month.id);
    }

    // Intercalary at the end of the year (afterMonthId: null)
    flushIntercalary(null);

    return out;
};



function buildMonthGrid({ year, month, monthIndex, daysInMonth, baseDays, weekdays, startWeekdayIndex, wrapWeekdays, absDayStart, calendar }) {
    const weekLen = weekdays.length || 7;

    const cells = [];

    if (!wrapWeekdays) {
        // If weekdays wrap, we just continue counting weekday index without resetting at the start of each month
        startWeekdayIndex = 0;
    }

    // leading blanks
    for (let i = 0; i < startWeekdayIndex; i++) {
        cells.push(makeEmptyCell(monthIndex, i, weekdays));
    };

    // in-month cells
    for (let d = 1; d <= daysInMonth; d++) {
        const weekdayIndex = (startWeekdayIndex + (d - 1)) % weekLen;

        const absDay = absDayStart + (d - 1); // ✅ absolute day index for this date
        const { moons, cycles } = buildCyclesForDay(calendar, absDay);

        cells.push({
            ...makeDayCell({ year, monthIndex, dayOfMonth: d, weekdayIndex, weekdays }),
            absDay,
            moons,
            cycles
        });
    }

    // trailing blanks to fill last week
    while (cells.length % weekLen !== 0) {
        const weekdayIndex = cells.length % weekLen;
        cells.push(makeEmptyCell(monthIndex, weekdayIndex, weekdays));
    };

    // chunk into weeks
    const weeks = [];
    for (let i = 0; i < cells.length; i += weekLen) {
        weeks.push({
            weekIndex: weeks.length,
            days: cells.slice(i, i + weekLen)
        });
    };

    return {
        monthId: month.id,
        name: month.name,
        monthIndex,
        daysInMonth,
        baseDays: baseDays ?? daysInMonth,
        adjusted: baseDays != null && daysInMonth !== baseDays,
        startWeekdayIndex,
        weeks
    };
};


function buildIntercalaryGrid({ year, ic, daysInPeriod, baseDays, weekdays, startWeekdayIndex, wrapWeekdays, absDayStart, calendar }) {
    const weekLen = weekdays.length || 7;
    const cells = [];

    if (!wrapWeekdays) {
        startWeekdayIndex = 0;
    }

    // leading blanks
    for (let i = 0; i < startWeekdayIndex; i++) {
        cells.push(makeEmptyCell(-1, i, weekdays));
    }

    // in-period cells
    for (let d = 1; d <= daysInPeriod; d++) {
        const weekdayIndex = (startWeekdayIndex + (d - 1)) % weekLen;
        const absDay = absDayStart + (d - 1);
        const { moons, cycles } = buildCyclesForDay(calendar, absDay);

        cells.push({
            ...makeDayCell({ year, monthIndex: -1, dayOfMonth: d, weekdayIndex, weekdays }),
            isIntercalary: true,
            intercalaryId: ic.id,
            absDay,
            moons,
            cycles
        });
    }

    // trailing blanks to fill last week
    while (cells.length % weekLen !== 0) {
        const weekdayIndex = cells.length % weekLen;
        cells.push(makeEmptyCell(-1, weekdayIndex, weekdays));
    }

    // chunk into weeks
    const weeks = [];
    for (let i = 0; i < cells.length; i += weekLen) {
        weeks.push({ weekIndex: weeks.length, days: cells.slice(i, i + weekLen) });
    }

    return {
        intercalaryId: ic.id,
        name: ic.name,
        daysInPeriod,
        baseDays: baseDays ?? daysInPeriod,
        adjusted: baseDays != null && daysInPeriod !== baseDays,
        startWeekdayIndex,
        weeks
    };
}


export const makeEmptyCell = (monthIndex, weekdayIndex, weekdays) => {
    const w = weekdays[weekdayIndex] || {};
    return {
        inMonth: false,
        dayOfMonth: null,
        monthIndex,
        weekdayIndex,
        weekdayId: w.id || null,
        weekdayName: w.name || null
    };
};

export const makeDayCell = ({ year, monthIndex, dayOfMonth, weekdayIndex, weekdays }) => {
    const w = weekdays[weekdayIndex] || {};
    return {
        inMonth: true,
        dayOfMonth,
        monthIndex,
        weekdayIndex,
        weekdayId: w.id || null,
        weekdayName: w.name || null
    };
};





function mod(n, m) {
    return ((n % m) + m) % m;
}



export function getYearLengthDays(calendar, year) {
    const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
    const intercalary = Array.isArray(calendar?.data?.intercalary) ? calendar.data.intercalary : [];
    let total = 0;

    for (let monthIndex = 0; monthIndex < months.length; monthIndex++) {
        const month = months[monthIndex];
        const ctx = { calendar, year, month, monthIndex };
        total += monthDaysWithAdjustments(month, ctx);
    }

    for (const ic of intercalary) {
        const ctx = { calendar, year, month: ic, monthIndex: -1 };
        total += monthDaysWithAdjustments(ic, ctx);
    }

    return total;
}

/**
 * Like getYearLengthDays but only counts days that advance the weekday counter.
 * Intercalary items with skipWeekdays=true are excluded.
 */
export function getWeekdayLengthDays(calendar, year) {
    const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
    const intercalary = Array.isArray(calendar?.data?.intercalary) ? calendar.data.intercalary : [];
    let total = 0;

    for (let monthIndex = 0; monthIndex < months.length; monthIndex++) {
        const month = months[monthIndex];
        const ctx = { calendar, year, month, monthIndex };
        total += monthDaysWithAdjustments(month, ctx);
    }

    for (const ic of intercalary) {
        if (ic.skipWeekdays) continue; // Timeless — does not advance the weekday counter
        const ctx = { calendar, year, month: ic, monthIndex: -1 };
        total += monthDaysWithAdjustments(ic, ctx);
    }

    return total;
}




export function getStartWeekdayIndexForYear(calendar, year) {
    const weekdays = Array.isArray(calendar?.data?.weekdays) ? calendar.data.weekdays : [];
    const weekLen = weekdays.length || 7;

    const startYear = toInt(calendar?.data?.startYear, 0);
    const offset = toInt(calendar?.data?.weekdayOffset, 0); // weekday index for Jan 1 of startYear

    if (year === startYear) return mod(offset, weekLen);

    let days = 0;

    if (year > startYear) {
        for (let y = startYear; y < year; y++) {
        days += getWeekdayLengthDays(calendar, y);
        }
    } else {
        // going backwards: subtract prior years
        for (let y = year; y < startYear; y++) {
        days -= getWeekdayLengthDays(calendar, y);
        }
    }

    return mod(offset + days, weekLen);
}




const yearCache = new Map();
// key: calendar.id
// value: { yearLen: Map<number, number>, prefix: Map<number, number> }

export function clearCalendarYearCache(calendarId) {
    yearCache.delete(calendarId);
};


function getCalendarCache(calendar) {
    const id = calendar?.id || "unknown";
    let c = yearCache.get(id);
    if (!c) {
        c = { yearLen: new Map(), prefix: new Map(), weekdayYearLen: new Map(), weekdayPrefix: new Map() };
        yearCache.set(id, c);
    }
    return c;
}

export function getYearLengthDaysCached(calendar, year) {
    const c = getCalendarCache(calendar);
    if (c.yearLen.has(year)) return c.yearLen.get(year);

    const len = getYearLengthDays(calendar, year);
    c.yearLen.set(year, len);
    return len;
}

// prefix sum: total days from startYear up to year (exclusive)
export function getDaysFromStartYear(calendar, year) {
    const c = getCalendarCache(calendar);
    const startYear = toInt(calendar?.data?.startYear, 0);

    // If we’ve computed prefix for this year, return it
    if (c.prefix.has(year)) return c.prefix.get(year);

    // Build prefix sums progressively in the direction needed
    // We'll compute from startYear outward in whichever direction is requested.

    // Ensure startYear prefix = 0
    if (!c.prefix.has(startYear)) c.prefix.set(startYear, 0);

    const MAX_YEAR_SPAN = 500_000; // safety cap to prevent runaway loops

    if (year > startYear) {
        // compute forward up to year
        const limit = Math.min(year, startYear + MAX_YEAR_SPAN);
        for (let y = startYear; y < limit; y++) {
        if (!c.prefix.has(y + 1)) {
            const prev = c.prefix.get(y);
            const len = getYearLengthDaysCached(calendar, y);
            c.prefix.set(y + 1, prev + len);
        }
        }
        if (year > limit) {
            // Extrapolate using average year length to avoid runaway loops
            const avgLen = limit > startYear ? (c.prefix.get(limit) - c.prefix.get(startYear)) / (limit - startYear) : 0;
            return (c.prefix.get(limit) ?? 0) + avgLen * (year - limit);
        }
        return c.prefix.get(year);
    } else if (year < startYear) {
        // compute backward down to year
        const limit = Math.max(year, startYear - MAX_YEAR_SPAN);
        for (let y = startYear; y > limit; y--) {
        if (!c.prefix.has(y - 1)) {
            const curr = c.prefix.get(y);
            const lenPrev = getYearLengthDaysCached(calendar, y - 1);
            c.prefix.set(y - 1, curr - lenPrev);
        }
        }
        if (year < limit) {
            const avgLen = startYear > limit ? (c.prefix.get(startYear) - c.prefix.get(limit)) / (startYear - limit) : 0;
            return (c.prefix.get(limit) ?? 0) - avgLen * (limit - year);
        }
        return c.prefix.get(year);
    }

    return 0;
}

export function getWeekdayLengthDaysCached(calendar, year) {
    const c = getCalendarCache(calendar);
    if (c.weekdayYearLen.has(year)) return c.weekdayYearLen.get(year);
    const len = getWeekdayLengthDays(calendar, year);
    c.weekdayYearLen.set(year, len);
    return len;
}

/**
 * Prefix sum of weekday-advancing days from startYear up to (but not including) year.
 * Mirrors getDaysFromStartYear but excludes skipWeekdays intercalary items.
 * Used exclusively for computing the starting weekday index of a year.
 */
export function getWeekdayDaysFromStartYear(calendar, year) {
    const c = getCalendarCache(calendar);
    const startYear = toInt(calendar?.data?.startYear, 0);

    if (c.weekdayPrefix.has(year)) return c.weekdayPrefix.get(year);

    if (!c.weekdayPrefix.has(startYear)) c.weekdayPrefix.set(startYear, 0);

    const MAX_YEAR_SPAN = 500_000; // safety cap to prevent runaway loops

    if (year > startYear) {
        const limit = Math.min(year, startYear + MAX_YEAR_SPAN);
        for (let y = startYear; y < limit; y++) {
            if (!c.weekdayPrefix.has(y + 1)) {
                const prev = c.weekdayPrefix.get(y);
                const len = getWeekdayLengthDaysCached(calendar, y);
                c.weekdayPrefix.set(y + 1, prev + len);
            }
        }
        if (year > limit) {
            // Extrapolate: weekday offset repeats on a cycle, but linear avg is fine for display
            const avgLen = limit > startYear ? (c.weekdayPrefix.get(limit) - c.weekdayPrefix.get(startYear)) / (limit - startYear) : 0;
            return (c.weekdayPrefix.get(limit) ?? 0) + avgLen * (year - limit);
        }
        return c.weekdayPrefix.get(year);
    } else if (year < startYear) {
        const limit = Math.max(year, startYear - MAX_YEAR_SPAN);
        for (let y = startYear; y > limit; y--) {
            if (!c.weekdayPrefix.has(y - 1)) {
                const curr = c.weekdayPrefix.get(y);
                const lenPrev = getWeekdayLengthDaysCached(calendar, y - 1);
                c.weekdayPrefix.set(y - 1, curr - lenPrev);
            }
        }
        if (year < limit) {
            const avgLen = startYear > limit ? (c.weekdayPrefix.get(startYear) - c.weekdayPrefix.get(limit)) / (startYear - limit) : 0;
            return (c.weekdayPrefix.get(limit) ?? 0) - avgLen * (limit - year);
        }
        return c.weekdayPrefix.get(year);
    }

    return 0;
}

export function getStartWeekdayIndexForYearCached(calendar, year) {
    const weekdays = Array.isArray(calendar?.data?.weekdays) ? calendar.data.weekdays : [];
    const weekLen = weekdays.length || 7;

    const offset = toInt(calendar?.data?.weekdayOffset, 0);
    // Use weekday-only prefix sum so skipWeekdays IC days don't shift the
    // weekday counter when crossing year boundaries.
    const daysFromStart = getWeekdayDaysFromStartYear(calendar, year);

    return mod(offset + daysFromStart, weekLen);
}


// ── calendar bounds / clamping ────────────────────────────────────────────────

/**
 * Return the absolute-day boundaries implied by the calendar's startYear / endYear.
 * endYear is treated as exclusive (the last valid year is endYear − 1).
 */
export function getCalendarBounds(calendar) {
    const startYear = toInt(calendar?.data?.startYear, 0);
    const endYear   = toInt(calendar?.data?.endYear, 10000);
    const minAbs    = getDaysFromStartYear(calendar, startYear);
    const maxAbs    = getDaysFromStartYear(calendar, endYear);
    return { startYear, endYear, minAbs, maxAbs };
}

/** Clamp an internal year to the calendar's [startYear, endYear) range. */
export function clampYear(calendar, year) {
    const { startYear, endYear } = getCalendarBounds(calendar);
    return Math.max(startYear, Math.min(endYear - 1, year));
}

/** Clamp an absolute-day value to the calendar's bounds. */
export function clampAbs(calendar, abs) {
    const { minAbs, maxAbs } = getCalendarBounds(calendar);
    return Math.max(minAbs, Math.min(maxAbs, abs));
}

/**
 * Clamp a viewport { start, end } so it stays within the calendar's abs bounds.
 * Preserves the span if possible; shrinks only when the span exceeds the total range.
 */
export function clampViewport(calendar, start, end) {
    const { minAbs, maxAbs } = getCalendarBounds(calendar);
    const totalRange = maxAbs - minAbs;
    let span = end - start;

    // If the span exceeds the total calendar range, shrink it
    if (span > totalRange) span = totalRange;

    // Slide the window back inside bounds
    if (start < minAbs) {
        start = minAbs;
        end   = start + span;
    }
    if (end > maxAbs) {
        end   = maxAbs;
        start = end - span;
    }

    return { start, end };
}

/**
 * Convert an absolute-day value from one calendar system to another,
 * using each calendar's absoluteStart (epoch offset) for alignment.
 *
 * Returns { abs, year, month, day, intercalaryId? } in the target calendar.
 */
export function convertDate(fromCalendar, toCalendar, absInFrom) {
    const fromEpoch = toInt(fromCalendar?.data?.absoluteStart, 0);
    const toEpoch   = toInt(toCalendar?.data?.absoluteStart, 0);
    const universalDay = absInFrom + fromEpoch;
    const absInTo      = universalDay - toEpoch;
    return { ...toDateObject(toCalendar, absInTo), abs: absInTo };
}


/**
 * Convert a { year, month, day } date object to a universal absolute day integer.
 *
 * toAbsoluteDate produces a calendar-local abs anchored at startYear (abs 0 =
 * first day of startYear).  Two calendars with different startYear values would
 * produce different local-abs values for the same {year, month, day}, so we
 * first normalise to a year-0 anchor by subtracting getDaysFromStartYear(cal, 0),
 * then apply the calendar's absoluteStart epoch offset.
 *
 * The result is calendar-independent and can be compared across any calendar.
 */
export function toUniversalAbs(calendar, dateObj) {
    const localAbs = toAbsoluteDate(calendar, dateObj);
    if (localAbs == null) return localAbs;
    const year0Offset = getDaysFromStartYear(calendar, 0);
    return localAbs - year0Offset + toInt(calendar?.data?.absoluteStart, 0);
}


/**
 * Convert a universal absolute day integer back to a { year, month, day } date
 * object for a given calendar.
 * Inverse of toUniversalAbs.
 */
export function fromUniversalAbs(calendar, universalAbs) {
    if (universalAbs == null) return null;
    const year0Offset = getDaysFromStartYear(calendar, 0);
    const localAbs = universalAbs + year0Offset - toInt(calendar?.data?.absoluteStart, 0);
    return toDateObject(calendar, localAbs);
}


/**
 * Convert a universal absolute day to a calendar-local absolute day
 * (startYear-relative, matching grid cell.absDay values).
 */
export function universalToLocalAbs(calendar, universalAbs) {
    if (universalAbs == null) return universalAbs;
    const year0Offset = getDaysFromStartYear(calendar, 0);
    return universalAbs + year0Offset - toInt(calendar?.data?.absoluteStart, 0);
}


/**
 * Convert a calendar-local absolute day (startYear-relative) to universal.
 */
export function localToUniversalAbs(calendar, localAbs) {
    if (localAbs == null) return localAbs;
    const year0Offset = getDaysFromStartYear(calendar, 0);
    return localAbs - year0Offset + toInt(calendar?.data?.absoluteStart, 0);
}


/**
 * Convert a { year, month, day } or { year, intercalaryId, day } date object to
 * an absolute day integer relative to the calendar's startYear.
 *
 * month is 0-based when provided. intercalaryId takes priority over month.
 *
 * e.g. { year: startYear, month: 0, day: 1 } → 0
 */
export function toAbsoluteDate(calendar, { day, month, year, intercalaryId }) {
    const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
    const intercalary = Array.isArray(calendar?.data?.intercalary) ? calendar.data.intercalary : [];
    const y = toInt(year, 0);

    // All days from the calendar origin up to the start of this year
    let abs = getDaysFromStartYear(calendar, y);

    // --- Intercalary-based date: walk segments in calendar order until we hit the target ---
    if (intercalaryId) {
        // 'start' intercalary
        for (const ic of intercalary) {
            if (ic.afterMonthId !== 'start') continue;
            if (ic.id === intercalaryId) return abs + toInt(day, 1) - 1;
            const ctx = { calendar, year: y, month: ic, monthIndex: -1 };
            abs += monthDaysWithAdjustments(ic, ctx);
        }
        // months + intercalary after each
        for (let mi = 0; mi < months.length; mi++) {
            const m = months[mi];
            const ctx = { calendar, year: y, month: m, monthIndex: mi };
            abs += monthDaysWithAdjustments(m, ctx);
            for (const ic of intercalary) {
                if (ic.afterMonthId !== m.id) continue;
                if (ic.id === intercalaryId) return abs + toInt(day, 1) - 1;
                const icCtx = { calendar, year: y, month: ic, monthIndex: -1 };
                abs += monthDaysWithAdjustments(ic, icCtx);
            }
        }
        // end-of-year intercalary
        for (const ic of intercalary) {
            if ((ic.afterMonthId ?? null) !== null) continue;
            if (ic.id === intercalaryId) return abs + toInt(day, 1) - 1;
            const icCtx = { calendar, year: y, month: ic, monthIndex: -1 };
            abs += monthDaysWithAdjustments(ic, icCtx);
        }
        return abs; // intercalaryId not found
    }

    // --- Month-based date ---
    // Add intercalary days at the start of the year
    for (const ic of intercalary) {
        if (ic.afterMonthId === 'start') {
            const ctx = { calendar, year: y, month: ic, monthIndex: -1 };
            abs += monthDaysWithAdjustments(ic, ctx);
        }
    }

    // Add days for each preceding month (and intercalary after each) in this year (month is 0-based)
    const monthIndex = toInt(month, 0);
    for (let mi = 0; mi < monthIndex && mi < months.length; mi++) {
        const m = months[mi];
        const ctx = { calendar, year: y, month: m, monthIndex: mi };
        abs += monthDaysWithAdjustments(m, ctx);

        // Intercalary after this month
        for (const ic of intercalary) {
            if (ic.afterMonthId === m.id) {
                const icCtx = { calendar, year: y, month: ic, monthIndex: -1 };
                abs += monthDaysWithAdjustments(ic, icCtx);
            }
        }
    }

    // Add the day offset within the month (day is 1-based)
    abs += toInt(day, 1) - 1;

    return abs;
}


/**
 * Convert an absolute day integer back to a { year, month, day } date object
 * (month is 0-based, day is 1-based).
 *
 * e.g. 0 → { year: startYear, month: 0, day: 1 }
 */
export function toDateObject(calendar, abs) {
    const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
    const intercalary = Array.isArray(calendar?.data?.intercalary) ? calendar.data.intercalary : [];
    const startYear = toInt(calendar?.data?.startYear, 0);

    abs = toInt(abs, 0);

    // Use binary search to find the year for this abs value (avoids O(N) walk
    // for extreme values like billions of days).
    let year = startYear;

    // Estimate a rough year range using an average year length, then binary-search.
    const avgYearLen = (() => {
        const probe = 100;
        const d = getDaysFromStartYear(calendar, startYear + probe) - getDaysFromStartYear(calendar, startYear);
        return d > 0 ? d / probe : 365;
    })();

    const SEARCH_CAP = 1_000_000_000; // absolute bound so the loop can't run away
    let lo = Math.max(startYear - SEARCH_CAP, Math.floor(startYear + (abs - getDaysFromStartYear(calendar, startYear)) / avgYearLen) - 10);
    let hi = lo + 20;

    // Expand range until it brackets the target
    let guard = 0;
    while (getDaysFromStartYear(calendar, lo) > abs && guard++ < 200) lo -= Math.max(1, Math.abs(hi - lo));
    guard = 0;
    while (getDaysFromStartYear(calendar, hi + 1) <= abs && guard++ < 200) hi += Math.max(1, Math.abs(hi - lo));

    // Binary search within [lo, hi]
    guard = 0;
    while (lo < hi && guard++ < 100) {
        const mid = Math.floor((lo + hi + 1) / 2);
        if (getDaysFromStartYear(calendar, mid) <= abs) lo = mid;
        else hi = mid - 1;
    }
    year = lo;

    // Final guard: zero-length year protection
    if (getDaysFromStartYear(calendar, year + 1) === getDaysFromStartYear(calendar, year)) {
        // leave year as-is
    }

    // Days remaining after stripping out all complete preceding years
    let remaining = abs - getDaysFromStartYear(calendar, year);

    // Helper: check if `remaining` falls inside an intercalary period.
    // Returns { year, intercalaryId, day } if so, null otherwise (and subtracts the period).
    const tryIntercalary = (ic) => {
        const ctx = { calendar, year, month: ic, monthIndex: -1 };
        const d = monthDaysWithAdjustments(ic, ctx);
        if (d <= 0) return null;
        if (remaining < d) {
            return { year, intercalaryId: ic.id, day: remaining + 1 };
        }
        remaining -= d;
        return null;
    };

    // Intercalary at the start of the year
    for (const ic of intercalary) {
        if (ic.afterMonthId !== 'start') continue;
        const hit = tryIntercalary(ic);
        if (hit) return hit;
    }

    // Walk through months (and intercalary after each) to find the right segment
    for (let mi = 0; mi < months.length; mi++) {
        const m = months[mi];
        const ctx = { calendar, year, month: m, monthIndex: mi };
        const daysInMonth = monthDaysWithAdjustments(m, ctx);

        if (remaining < daysInMonth) {
            return {
                year,
                month: mi,   // 0-based
                day: remaining + 1  // 1-based
            };
        }
        remaining -= daysInMonth;

        // Intercalary after this month
        for (const ic of intercalary) {
            if (ic.afterMonthId !== m.id) continue;
            const hit = tryIntercalary(ic);
            if (hit) return hit;
        }
    }

    // End-of-year intercalary (afterMonthId: null)
    for (const ic of intercalary) {
        if ((ic.afterMonthId ?? null) !== null) continue;
        const hit = tryIntercalary(ic);
        if (hit) return hit;
    }

    // Fallback: abs is past the last day of the year (shouldn't happen with valid input)
    return { year, month: Math.max(0, months.length - 1), day: remaining + 1 };
}




export const useCalendarYearStructure = (calendar, year) => {
    // Track the last key we computed so we can skip redundant work.
    const lastKeyRef = useRef(null);

    const [yearView, setYearView] = useState(null);

    useEffect(() => {
        if (!calendar) {
            lastKeyRef.current = null;
            setYearView(null);
            return;
        }

        const key = `${calendar.id}:${calendar.updated_at ?? 0}:${year}`;
        if (key === lastKeyRef.current) return;
        lastKeyRef.current = key;

        // Yield to the browser to paint the workspace shell first,
        // then perform the (potentially expensive) year-structure build.
        const id = requestAnimationFrame(() => {
            const startWeekdayIndex = getStartWeekdayIndexForYearCached(calendar, year);
            setYearView(buildYearView(calendar, year, startWeekdayIndex));
        });

        return () => cancelAnimationFrame(id);
    }, [calendar, year]);

    return yearView;
};





// circular distance on [0, 1)
function circDist01(a, b) {
  const d = Math.abs(a - b);
  return Math.min(d, 1 - d);
}


function mod1(x) {
  x = x % 1;
  if (x < 0) x += 1;
  return x;
};


function toNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};


function computeMoonPhase01({ absDay, cycle }) {
  const period = toNum(cycle?.period, 0);
  if (!period) return 0;

  const epochAbsDay = toNum(cycle?.epochAbsDay, 0); // phase=0 FULL at this abs day
  const phaseOffset = toNum(cycle?.phaseOffset, 0); // optional; 0..1

  return mod1(((absDay - epochAbsDay) / period) + phaseOffset);
};


export function buildCyclesForDay(calendar, absDay) {
  const cycles = Array.isArray(calendar?.data?.cycles) ? calendar.data.cycles : [];
  if (!cycles.length) return { moons: [], cycles: [] };

  const moons = [];
  const cycleHits = [];

  for (const c of cycles) {
    const phase01 = computeMoonPhase01({ absDay, cycle: c });

    // ---------- MOONS ----------
    if (c?.isMoon) {
      const phaseCount = Math.max(1, Math.trunc(toNum(c.phaseCount, 4) || 4));

      // nearest discrete step (0..phaseCount-1)
      const step = mod(Math.round(phase01 * phaseCount), phaseCount);
      const stepPhase01 = step / phaseCount;

      // tolerance for showing phase markers
      const tol = Math.min(0.5 / phaseCount, 0.02);

      if (circDist01(phase01, stepPhase01) <= tol) {
        moons.push({
          cycleId: c.id,
          ...c,
          name: c.name,
          phase01: stepPhase01,
          phaseStep: step,
          phaseCount,
        });
      }

      continue;
    }

    // ---------- NON-MOON CYCLES ----------
    // Only show on FULL alignment (phase ≈ 0)
    // This is the same as checking closeness to 0 or 1 on the unit circle.
    const fullTol = 0.02; // slightly forgiving to handle non-integer periods

    if (circDist01(phase01, 0) <= fullTol) {
      cycleHits.push({
        cycleId: c.id,
        ...c,
        name: c.name,
        phase01: 0,
      });
    }
  }

  return { moons, cycles: cycleHits };
}



/**
 * Returns all eras that are active (cover) the given absolute year.
 * Supports isStartingEra (no start, only end) and isEndingEra (no end, only start).
 * An era with end === 0 (or end < start) and !isEndingEra is treated as open-ended / ongoing.
 */
export function getActiveErasForYear(calendar, year) {
    const eras = Array.isArray(calendar?.data?.eras) ? calendar.data.eras : [];
    return eras.filter(era => {
        const start = toInt(era.start, 0);
        const end   = toInt(era.end,   0);

        // isStartingEra: always been on, only has an end
        if (era.isStartingEra) {
            const hasEnd = end !== 0;
            return hasEnd ? (year <= end) : true;
        }

        // isEndingEra: starts at start, never ends
        if (era.isEndingEra) {
            return year >= start;
        }

        const hasEnd = end !== 0 && end >= start;
        return hasEnd ? (year >= start && year <= end) : (year >= start);
    });
}

/**
 * Resolve an era boundary to an absolute day, with optional month/day precision.
 * `which` is 'start' or 'end'.
 * For 'start': returns the first day of the era boundary.
 * For 'end': returns the last day of the era boundary (end of year/month/day).
 */
export function getEraAbsDay(calendar, era, which) {
    if (which === 'start' && era.isStartingEra) return -Infinity;
    if (which === 'end' && era.isEndingEra) return Infinity;

    const year = toInt(which === 'start' ? era.start : era.end, 0);
    const monthIdx = which === 'start' ? era.startMonth : era.endMonth;
    const day = which === 'start' ? era.startDay : era.endDay;

    // Year-only precision
    if (monthIdx == null && day == null) {
        if (which === 'start') {
            return getDaysFromStartYear(calendar, year);
        } else {
            // End of year = start of next year - 1 day... but we use start-of-next-year
            // for width calculations (like the old code did with endYear+1)
            return getDaysFromStartYear(calendar, year + 1);
        }
    }

    // Month (and optionally day) precision
    const mi = toInt(monthIdx, 0);
    if (day != null) {
        return toAbsoluteDate(calendar, { month: mi, day: toInt(day, 1), year });
    }
    // Month-only: start = first day of month, end = last day of month
    if (which === 'start') {
        return toAbsoluteDate(calendar, { month: mi, day: 1, year });
    } else {
        const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
        const m = months[mi];
        const lastDay = m ? monthDaysWithAdjustments(m, { calendar, year, month: m, monthIndex: mi }) : 1;
        return toAbsoluteDate(calendar, { month: mi, day: lastDay, year });
    }
}

/**
 * Returns the display year for a given absolute year within an era.
 * If the era has resetYear=true, the year is relative to era.start, offset by era.yearOffset.
 * e.g. start=450, yearOffset=1, absoluteYear=452 → display year 3.
 * If reverseCount=true, counts down from the era's end year instead.
 * e.g. end=500, yearOffset=1, absoluteYear=498 → display year 3 (counting down).
 * Returns null if the era doesn't reset the year.
 */
export function getEraDisplayYear(era, absoluteYear) {
    if (!era?.resetYear) return null;
    const yearOffset = toInt(era.yearOffset,  1);

    if (era.reverseCount) {
        // Countdown: years remaining until era end
        const end = toInt(era.end, 0);
        return (end - absoluteYear) + yearOffset;
    }

    const start = toInt(era.start, 0);
    return (absoluteYear - start) + yearOffset;
}


/**
 * Convert an internal year to a display year, respecting the calendar's
 * useYearZero setting.
 *
 * When useYearZero is true (default), display === internal.
 * When useYearZero is false, there is no year 0 in the display:
 *   internal  0 → display  1
 *   internal  1 → display  2
 *   internal −1 → display −1
 *   internal −2 → display −2
 *   etc.
 */
export function toDisplayYear(calendar, internalYear) {
    if (calendar?.data?.useYearZero !== false) return internalYear;
    const y = toInt(internalYear, 0);
    return y >= 0 ? y + 1 : y;
}

/**
 * Convert a display year back to an internal year, respecting the calendar's
 * useYearZero setting.
 *
 * When useYearZero is true (default), internal === display.
 * When useYearZero is false:
 *   display  1 → internal  0
 *   display  2 → internal  1
 *   display −1 → internal −1
 *   display  0 → invalid (returns null)
 */
export function fromDisplayYear(calendar, displayYear) {
    if (calendar?.data?.useYearZero !== false) return displayYear;
    const y = toInt(displayYear, 0);
    if (y === 0) return null; // year 0 doesn't exist in display
    return y > 0 ? y - 1 : y;
}

/**
 * Format an internal year as a display string, respecting useYearZero.
 */
export function formatYearDisplay(calendar, internalYear) {
    return String(toDisplayYear(calendar, internalYear));
}


/**
 * Get the active named year for a given internal year.
 * Named years cycle infinitely through the namedYears array.
 * The offset shifts which named year aligns with the start year
 * (year 0 if useYearZero, otherwise year 1).
 *
 * Returns the named year object, or null if named years are disabled / empty.
 */
export function getActiveNamedYear(calendar, internalYear) {
    const namedYears = calendar?.data?.namedYears;
    if (!namedYears?.length) return null;

    const offset = toInt(calendar?.data?.namedYearsOffset, 0);
    const startYear = toInt(calendar?.data?.startYear, 0);

    // Compute a 0-based index from the internal year relative to startYear + offset
    const raw = internalYear - startYear - offset;
    const len = namedYears.length;
    const idx = ((raw % len) + len) % len;

    return namedYears[idx];
}

// ─── Event Duration ───────────────────────────────────────────────────────────

/**
 * Compute a human-readable duration breakdown between two event date objects
 * using the calendar's own year and month lengths (leap/adjustment rules apply).
 *
 * Returns a string like "2 years, 3 months, 14 days, 6 hours, 30 minutes"
 * (zero-value units are omitted). Returns null when the duration cannot be
 * computed (missing abs values, or end before start).
 *
 * @param {object} calendar  - full calendar entity
 * @param {object} startDate - event start { abs, hour?, minute? }
 * @param {object} endDate   - event end   { abs, hour?, minute? }
 * @returns {string|null}
 */
export function formatEventDuration(calendar, startDate, endDate) {
    if (startDate?.abs == null || endDate?.abs == null) return null;
    let deltaDays = endDate.abs - startDate.abs;
    if (deltaDays < 0) return null;

    // Time component — handle borrow
    const startMins = (toInt(startDate.hour, 0)) * 60 + toInt(startDate.minute, 0);
    const endMins   = (toInt(endDate.hour,   0)) * 60 + toInt(endDate.minute,   0);
    let deltaMinutes = endMins - startMins;
    if (deltaMinutes < 0) { deltaDays -= 1; deltaMinutes += 24 * 60; }
    const hours   = Math.floor(deltaMinutes / 60);
    const minutes = deltaMinutes % 60;

    const monthsData  = Array.isArray(calendar?.data?.months)      ? calendar.data.months      : [];
    const intercalary = Array.isArray(calendar?.data?.intercalary)  ? calendar.data.intercalary : [];

    // Build the ordered list of segments (months + intercalary) for a given year.
    // Intercalary days do NOT count toward the "months" counter but do consume days.
    function getSegments(year) {
        const segs = [];
        for (const ic of intercalary) {
            if (ic.afterMonthId === 'start') segs.push({ isIntercalary: true, data: ic, year });
        }
        for (let mi = 0; mi < monthsData.length; mi++) {
            const m = monthsData[mi];
            segs.push({ isIntercalary: false, data: m, monthIndex: mi, year });
            for (const ic of intercalary) {
                if (ic.afterMonthId === m.id) segs.push({ isIntercalary: true, data: ic, year });
            }
        }
        for (const ic of intercalary) {
            if ((ic.afterMonthId ?? null) === null) segs.push({ isIntercalary: true, data: ic, year });
        }
        return segs;
    }

    function segDays(seg) {
        return monthDaysWithAdjustments(seg.data, {
            calendar,
            year: seg.year,
            month: seg.data,
            monthIndex: seg.isIntercalary ? -1 : seg.monthIndex,
        });
    }

    // Find the segment index that contains the start date
    const startLocal = fromUniversalAbs(calendar, startDate.abs);
    let currentYear = startLocal ? startLocal.year : toInt(calendar?.data?.startYear, 0);
    let segs = getSegments(currentYear);

    let startSegIdx = 0;
    if (startLocal?.intercalaryId) {
        const i = segs.findIndex((s) => s.isIntercalary && s.data.id === startLocal.intercalaryId);
        if (i >= 0) startSegIdx = i;
    } else if (startLocal?.month != null) {
        const i = segs.findIndex((s) => !s.isIntercalary && s.monthIndex === startLocal.month);
        if (i >= 0) startSegIdx = i;
    }

    let years  = 0;
    let months = 0;

    // Peel off full years first (efficient for long spans)
    while (deltaDays > 0) {
        const yearLen = getYearLengthDaysCached(calendar, currentYear);
        if (yearLen > 0 && deltaDays >= yearLen) {
            years++;
            deltaDays -= yearLen;
            currentYear++;
            segs = getSegments(currentYear);
            startSegIdx = 0;
        } else {
            break;
        }
    }

    // Peel off segments (months + intercalary) for the remainder
    let segIdx = startSegIdx;
    while (deltaDays > 0) {
        if (segIdx >= segs.length) {
            currentYear++;
            segs = getSegments(currentYear);
            segIdx = 0;
        }
        const seg = segs[segIdx];
        const d = segDays(seg);
        if (d <= 0) { segIdx++; continue; }
        if (deltaDays >= d) {
            if (!seg.isIntercalary) months++;
            deltaDays -= d;
            segIdx++;
        } else {
            break;
        }
    }

    const days = deltaDays;
    const parts = [];
    if (years   > 0) parts.push(`${years} ${years   === 1 ? 'year'   : 'years'}`);
    if (months  > 0) parts.push(`${months} ${months  === 1 ? 'month'  : 'months'}`);
    if (days    > 0) parts.push(`${days} ${days    === 1 ? 'day'    : 'days'}`);
    if (hours   > 0) parts.push(`${hours} ${hours   === 1 ? 'hour'   : 'hours'}`);
    if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
    return parts.length ? parts.join(', ') : '0 days';
}


// ─── Recurring event expansion ────────────────────────────────────────────────

/**
 * Evaluate a single repeat condition.
 * ctx = { delta, cell, seg, segInMonthCells, startDateObj, numMonths, weekLen, currentYear }
 */
function evalRepeatCondition(cond, ctx) {
    if (!cond) return false;
    const { delta, cell, seg, segInMonthCells, startDateObj, numMonths, weekLen, currentYear } = ctx;

    // ── Calendar-aware types ──────────────────────────────────────────────────

    if (cond.type === 'weekly') {
        if (!cell?.inMonth) return false;
        const interval      = Math.max(1, toInt(cond.value, 1) || 1);
        const targetWeekday = cond.weekday != null ? toInt(cond.weekday, 0) : 0;
        if (cell.weekdayIndex !== targetWeekday) return false;
        const weeksSinceStart = Math.floor(delta / weekLen);
        return weeksSinceStart % interval === 0;
    }

    if (cond.type === 'monthly_day') {
        if (!cell?.inMonth) return false;
        const interval    = Math.max(1, toInt(cond.value, 1) || 1);
        const targetDay   = startDateObj?.day ?? 1;
        if (cell.dayOfMonth !== targetDay) return false;
        const startMonthIdx = startDateObj?.month ?? 0;
        const startYearVal  = startDateObj?.year ?? currentYear;
        const totalMonths   = (currentYear - startYearVal) * numMonths + ((seg?.monthIndex ?? 0) - startMonthIdx);
        return totalMonths >= 0 && totalMonths % interval === 0;
    }

    if (cond.type === 'monthly_nth_weekday') {
        if (!cell?.inMonth) return false;
        const interval      = Math.max(1, toInt(cond.value, 1) || 1);
        const targetWeekday = cond.weekday != null ? toInt(cond.weekday, 0) : 0;
        const nth           = cond.nth != null ? toInt(cond.nth, 1) : 1;
        if (cell.weekdayIndex !== targetWeekday) return false;
        const matching  = segInMonthCells.filter(c => c.weekdayIndex === targetWeekday);
        const target    = nth === -1 ? matching[matching.length - 1] : matching[nth - 1];
        if (!target || target.absDay !== cell.absDay) return false;
        const startMonthIdx = startDateObj?.month ?? 0;
        const startYearVal  = startDateObj?.year ?? currentYear;
        const totalMonths   = (currentYear - startYearVal) * numMonths + ((seg?.monthIndex ?? 0) - startMonthIdx);
        return totalMonths >= 0 && totalMonths % interval === 0;
    }

    if (cond.type === 'yearly_day') {
        if (!cell?.inMonth) return false;
        const interval    = Math.max(1, toInt(cond.value, 1) || 1);
        const targetDay   = startDateObj?.day ?? 1;
        const targetMonth = startDateObj?.month ?? 0;
        if (cell.dayOfMonth !== targetDay) return false;
        if ((seg?.monthIndex ?? 0) !== targetMonth) return false;
        const startYearVal = startDateObj?.year ?? currentYear;
        const yearDiff     = currentYear - startYearVal;
        return yearDiff >= 0 && yearDiff % interval === 0;
    }

    if (cond.type === 'yearly_nth_weekday') {
        if (!cell?.inMonth) return false;
        const interval      = Math.max(1, toInt(cond.value, 1) || 1);
        const targetWeekday = cond.weekday != null ? toInt(cond.weekday, 0) : 0;
        const nth           = cond.nth != null ? toInt(cond.nth, 1) : 1;
        const targetMonths  = Array.isArray(cond.months) && cond.months.length > 0
            ? cond.months : [startDateObj?.month ?? 0];
        if (!targetMonths.includes(seg?.monthIndex ?? 0)) return false;
        if (cell.weekdayIndex !== targetWeekday) return false;
        const matching = segInMonthCells.filter(c => c.weekdayIndex === targetWeekday);
        const target   = nth === -1 ? matching[matching.length - 1] : matching[nth - 1];
        if (!target || target.absDay !== cell.absDay) return false;
        const startYearVal = startDateObj?.year ?? currentYear;
        const yearDiff     = currentYear - startYearVal;
        return yearDiff >= 0 && yearDiff % interval === 0;
    }

    // ── Delta-based types ─────────────────────────────────────────────────────

    if (cond.type === 'every') {
        const interval = toInt(cond.value, 0);
        const offset   = toInt(cond.offset, 0);
        if (!interval) return false;
        return ((delta - offset) % interval) === 0;
    }
    if (cond.type === 'after')  return delta > toInt(cond.value, 0);
    if (cond.type === 'before') return delta < toInt(cond.value, 0);
    if (cond.type === 'divisible') {
        const offset = toInt(cond.offset, 0);
        const parts  = String(cond.value || '').split(',').map(s => s.trim()).filter(Boolean);
        for (const part of parts) {
            const n = toInt(part, null);
            if (n === null || n === 0) continue;
            if (((delta - offset) % Math.abs(n)) === 0) return n > 0;
        }
        return false;
    }
    if (cond.type === 'year_in') {
        const days = String(cond.value || '').split(',').map(s => toInt(s.trim(), null)).filter(n => n !== null);
        return days.includes(delta);
    }
    if (cond.type === 'year_not_in') {
        const days = String(cond.value || '').split(',').map(s => toInt(s.trim(), null)).filter(n => n !== null);
        return !days.includes(delta);
    }
    if (cond.type === 'year_range') {
        const start = toInt(cond.value?.start, null);
        const end   = toInt(cond.value?.end,   null);
        if (start !== null && delta < start) return false;
        if (end   !== null && delta > end)   return false;
        return true;
    }

    return false;
}

function evaluateRepeatConditions(conditions, composite, ctx) {
    if (!Array.isArray(conditions) || conditions.length === 0) return false;
    const join = (composite || 'AND').toUpperCase();
    let result = evalRepeatCondition(conditions[0], ctx);
    for (let i = 1; i < conditions.length; i++) {
        const next = evalRepeatCondition(conditions[i], ctx);
        if (join === 'OR') result = result || next;
        else result = result && next;
    }
    return result;
}

/**
 * Expand a repeating event into local abs day numbers within the yearView.
 * Repeat shape (event.data.repeat):
 *   {
 *     enabled: boolean,
 *     composite: 'AND'|'OR',
 *     conditions: [{ id, type, value, offset }],
 *     end: { type: 'never'|'after'|'on_date', count?, date? },
 *     overrides: { [localAbs]: { skip?, splitFrom? } }
 *   }
 */
export function expandRecurringEvent(event, calendar, yearView) {
    const repeat = event?.data?.repeat;
    if (!repeat?.enabled) return null;

    const conditions = Array.isArray(repeat.conditions) ? repeat.conditions : [];
    if (conditions.length === 0) return null;

    const start = event.data?.start;
    if (!start || start.abs == null) return null;

    const startLocalAbs = universalToLocalAbs(calendar, start.abs);
    if (startLocalAbs == null) return null;

    const startDateObj = fromUniversalAbs(calendar, start.abs);
    const numMonths    = (Array.isArray(calendar?.data?.months)   ? calendar.data.months   : []).length || 12;
    const weekLen      = (Array.isArray(calendar?.data?.weekdays) ? calendar.data.weekdays : []).length || 7;
    const year         = yearView.year;

    const segments = yearView.segments ?? yearView.months ?? [];
    const overrides = repeat.overrides ?? {};

    // Determine split point (fork cutoff)
    let splitAtAbs = Infinity;
    for (const absKey of Object.keys(overrides)) {
        const ov = overrides[absKey];
        if (ov?.splitFrom != null) {
            const sf = toInt(absKey, Infinity);
            if (sf < splitAtAbs) splitAtAbs = sf;
        }
    }

    // End condition
    const endCond      = repeat.end ?? { type: 'never' };
    const maxCount     = endCond.type === 'after' ? Math.max(1, toInt(endCond.count, 1)) : Infinity;
    const endOnDateAbs = (endCond.type === 'on_date' && endCond.date?.abs != null)
        ? universalToLocalAbs(calendar, endCond.date.abs)
        : Infinity;

    const occurrences = [];
    let occCount = 0;

    // Walk every cell in the year view
    for (const seg of segments) {
        // Pre-compute in-month cells for this segment (needed for Nth-weekday evaluation)
        const segInMonthCells = [];
        for (const wk of (seg.weeks ?? []))
            for (const c of (wk.days ?? []))
                if (c.inMonth) segInMonthCells.push(c);

        for (const week of (seg.weeks ?? [])) {
            for (const cell of (week.days ?? [])) {
                const abs = cell.absDay;
                if (abs < startLocalAbs) continue;        // allow delta >= 0 so start day is included
                if (abs >= splitAtAbs)    continue;
                if (abs > endOnDateAbs)   return occurrences.length > 0 ? occurrences : null;
                if (occCount >= maxCount) return occurrences.length > 0 ? occurrences : null;
                if (overrides[abs]?.skip) continue;

                const delta = abs - startLocalAbs;
                const ctx   = { delta, cell, seg, segInMonthCells, startDateObj, numMonths, weekLen, currentYear: year };
                if (evaluateRepeatConditions(conditions, repeat.composite, ctx)) {
                    occurrences.push(abs);
                    occCount++;
                }
            }
        }
    }

    return occurrences.length > 0 ? occurrences : null;
}
