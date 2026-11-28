import { ID } from "../../../utils/helpers";

/**
 * Built-in calendar templates.
 *
 * Each template is a factory function that returns a fully-formed `data` object
 * ready to be spread onto a new calendar entity.  IDs are generated fresh on
 * every call so templates can be stamped out repeatedly without collisions.
 */

// ─── helpers ──────────────────────────────────────────────────────────────────

const weekday  = (name) => ({ id: `weekday-${ID()}`,  name });
const month    = (name, days, adjustments) => ({
    id: `month-${ID()}`,
    name,
    days,
    adjustments: adjustments || [],
});
const intercalary = (name, days, afterMonthId, opts = {}) => ({
    id: `intercalary-${ID()}`,
    name,
    days,
    afterMonthId,
    skipWeekdays: opts.skipWeekdays ?? false,
    adjustments:  opts.adjustments  ?? [],
});
const season = (name, color, startRef, startDay, endRef, endDay, monthIds) => {
    // startRef / endRef are indices used after month IDs are generated;
    // the caller passes the actual id maps.
    return {
        id: `season-${ID()}`,
        name,
        color,
        startMonthId:        startRef?.monthId        ?? null,
        startIntercalaryId:  startRef?.intercalaryId   ?? null,
        startDay,
        endMonthId:          endRef?.monthId            ?? null,
        endIntercalaryId:    endRef?.intercalaryId      ?? null,
        endDay,
    };
};
const era = (name, start, end, opts = {}) => ({
    id: `era-${ID()}`,
    name,
    start,
    end,
    isStartingEra: opts.isStartingEra ?? false,
    isEndingEra: opts.isEndingEra ?? false,
    resetYear:  opts.resetYear  ?? false,
    reverseCount: opts.reverseCount ?? false,
    yearOffset: opts.yearOffset ?? 1,
    entityId:   null,
});
const cycle = (name, period, opts = {}) => ({
    id: `cycle-${ID()}`,
    name,
    period,
    epochAbsDay:  opts.epochAbsDay  ?? 0,
    isMoon:       opts.isMoon       ?? false,
    reverse:      opts.reverse      ?? false,
    phaseCount:   opts.phaseCount   ?? 8,
    phaseOffset:  opts.phaseOffset  ?? 0,
    entityId:     null,
});

// ─── Gregorian ────────────────────────────────────────────────────────────────

function buildGregorian() {
    const leapCondition = {
        id: `adjustment-${ID()}`,
        conditions: [
            { type: "divisible", value: "400, -100, 4" },
        ],
        effect: { days: 1 },
    };

    const months = [
        month("January",   31),
        month("February",  28, [leapCondition]),
        month("March",     31),
        month("April",     30),
        month("May",       31),
        month("June",      30),
        month("July",      31),
        month("August",    31),
        month("September", 30),
        month("October",   31),
        month("November",  30),
        month("December",  31),
    ];

    const weekdays = [
        weekday("Monday"),
        weekday("Tuesday"),
        weekday("Wednesday"),
        weekday("Thursday"),
        weekday("Friday"),
        weekday("Saturday"),
        weekday("Sunday"),
    ];

    const seasons = [
        season("Spring", "green",
            { monthId: months[2].id }, 1,
            { monthId: months[4].id }, 31),
        season("Summer", "yellow",
            { monthId: months[5].id }, 1,
            { monthId: months[7].id }, 31),
        season("Autumn", "orange",
            { monthId: months[8].id }, 1,
            { monthId: months[10].id }, 30),
        season("Winter", "blue",
            { monthId: months[11].id }, 1,
            { monthId: months[1].id }, 28),
    ];

    const eras = [
        era("BC", 0, -1, { isStartingEra: true, resetYear: true, reverseCount: true, yearOffset: 1 }),
        era("AD", 0, 0, { isEndingEra: true, resetYear: false }),
    ];

    const moonCycle = cycle("Moon", 29.53059, { isMoon: true, phaseCount: 8 });

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 10000,
        useYearZero: false,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: [],
        cycles: [moonCycle],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── Calendar of Harptos  (Forgotten Realms / D&D) ───────────────────────────
// 365 days: 12 × 30-day months + 5 intercalary festival days.
// Leap day: Shieldmeet every 4 years after Midsummer.

function buildHarptos() {
    const months = [
        month("Hammer",    30),
        month("Alturiak",  30),
        month("Ches",      30),
        month("Tarsakh",   30),
        month("Mirtul",    30),
        month("Kythorn",   30),
        month("Flamerule", 30),
        month("Eleasis",   30),
        month("Eleint",    30),
        month("Marpenoth", 30),
        month("Uktar",     30),
        month("Nightal",   30),
    ];

    const shieldmeetAdj = {
        id: `adjustment-${ID()}`,
        conditions: [{ type: "every", value: 4, offset: 0 }],
        effect: { days: 1 },
    };

    const ic = [
        intercalary("Midwinter",   1, months[0].id,  { skipWeekdays: true }),
        intercalary("Greengrass",  1, months[3].id,  { skipWeekdays: true }),
        intercalary("Midsummer",   1, months[6].id,  { skipWeekdays: true, adjustments: [shieldmeetAdj] }),
        intercalary("Highharvestide", 1, months[8].id, { skipWeekdays: true }),
        intercalary("Feast of the Moon", 1, months[10].id, { skipWeekdays: true }),
    ];

    const weekdays = [
        weekday("1st-day"),
        weekday("2nd-day"),
        weekday("3rd-day"),
        weekday("4th-day"),
        weekday("5th-day"),
        weekday("6th-day"),
        weekday("7th-day"),
        weekday("8th-day"),
        weekday("9th-day"),
        weekday("10th-day"),
    ];

    const seasons = [
        season("Winter",  "blue",   { monthId: months[0].id }, 1,  { monthId: months[2].id }, 30),
        season("Spring",  "green",  { monthId: months[3].id }, 1,  { monthId: months[5].id }, 30),
        season("Summer",  "yellow", { monthId: months[6].id }, 1,  { monthId: months[8].id }, 30),
        season("Autumn",  "orange", { monthId: months[9].id }, 1,  { monthId: months[11].id }, 30),
    ];

    const selune = cycle("Selûne", 30.4375, { isMoon: true, phaseCount: 8 });

    const eras = [
        era("Dalereckoning (DR)", 0, 0),
    ];

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 2000,
        useYearZero: true,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: ic,
        cycles: [selune],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── Greyhawk Calendar ────────────────────────────────────────────────────────
// 364 days: 12 × 28-day months + 7 × 1-day festivals.

function buildGreyhawk() {
    const months = [
        month("Fireseek",     28),
        month("Readying",     28),
        month("Coldeven",     28),
        month("Planting",     28),
        month("Flocktime",    28),
        month("Wealsun",      28),
        month("Reaping",      28),
        month("Goodmonth",    28),
        month("Harvester",    28),
        month("Patchwall",    28),
        month("Ready'reat",   28),
        month("Sunsebb",      28),
    ];

    const ic = [
        intercalary("Needfest",       7, "start",        { skipWeekdays: true }),
        intercalary("Growfest",       7, months[2].id,   { skipWeekdays: true }),
        intercalary("Richfest",       7, months[5].id,   { skipWeekdays: true }),
        intercalary("Brewfest",       7, months[8].id,   { skipWeekdays: true }),
    ];

    const weekdays = [
        weekday("Starday"),
        weekday("Sunday"),
        weekday("Moonday"),
        weekday("Godsday"),
        weekday("Waterday"),
        weekday("Earthday"),
        weekday("Freeday"),
    ];

    const seasons = [
        season("Winter",  "blue",   { monthId: months[0].id },  1, { monthId: months[2].id },  28),
        season("Spring",  "green",  { monthId: months[3].id },  1, { monthId: months[5].id },  28),
        season("Summer",  "yellow", { monthId: months[6].id },  1, { monthId: months[8].id },  28),
        season("Autumn",  "orange", { monthId: months[9].id },  1, { monthId: months[11].id }, 28),
    ];

    const luna   = cycle("Luna (Great Moon)",  28, { isMoon: true, phaseCount: 8 });
    const celene = cycle("Celene (Handmaiden)", 91, { isMoon: true, phaseCount: 4 });

    const eras = [
        era("Common Year (CY)", 0, 0),
    ];

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 2000,
        useYearZero: true,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: ic,
        cycles: [luna, celene],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── Exandrian Calendar (Critical Role) ──────────────────────────────────────
// 328 days: 11 months of varying length, 7-day weeks.

function buildExandria() {
    const months = [
        month("Horisal",   29),
        month("Misuthar",  30),
        month("Dualahei",  30),
        month("Thunsheer", 27),
        month("Unndilar",  28),
        month("Brussendar",31),
        month("Sydenstar", 32),
        month("Fessuran",  29),
        month("Quen'pillar",27),
        month("Cuersaar",  29),
        month("Duscar",    32),
    ];

    const weekdays = [
        weekday("Miresen"),
        weekday("Grissen"),
        weekday("Whelsen"),
        weekday("Conthsen"),
        weekday("Folsen"),
        weekday("Yulisen"),
        weekday("Da'leysen"),
    ];

    const seasons = [
        season("Spring", "green",  { monthId: months[0].id },  1, { monthId: months[2].id },  30),
        season("Summer", "yellow", { monthId: months[3].id },  1, { monthId: months[6].id },  32),
        season("Autumn", "orange", { monthId: months[7].id },  1, { monthId: months[8].id },  27),
        season("Winter", "blue",   { monthId: months[9].id },  1, { monthId: months[10].id }, 32),
    ];

    const catha  = cycle("Catha",  33,  { isMoon: true, phaseCount: 8 });
    const ruidus = cycle("Ruidus", 328, { isMoon: true, phaseCount: 8 });

    const eras = [
        era("Post-Divergence (PD)", 0, 0),
    ];

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 2000,
        useYearZero: true,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: [],
        cycles: [catha, ruidus],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── Golarion Calendar (Pathfinder) ──────────────────────────────────────────
// Mirrors the Gregorian structure: 365 days, 12 months, 7-day weeks.
// Leap year every 8 years.

function buildGolarion() {
    const leapCondition = {
        id: `adjustment-${ID()}`,
        conditions: [{ type: "every", value: 8, offset: 0 }],
        effect: { days: 1 },
    };

    const months = [
        month("Abadius",    31),
        month("Calistril",  28, [leapCondition]),
        month("Pharast",    31),
        month("Gozran",     30),
        month("Desnus",     31),
        month("Sarenith",   30),
        month("Erastus",    31),
        month("Arodus",     31),
        month("Rova",       30),
        month("Lamashan",   31),
        month("Neth",       30),
        month("Kuthona",    31),
    ];

    const weekdays = [
        weekday("Moonday"),
        weekday("Toilday"),
        weekday("Wealday"),
        weekday("Oathday"),
        weekday("Fireday"),
        weekday("Starday"),
        weekday("Sunday"),
    ];

    const seasons = [
        season("Spring", "green",
            { monthId: months[2].id }, 1,
            { monthId: months[4].id }, 31),
        season("Summer", "yellow",
            { monthId: months[5].id }, 1,
            { monthId: months[7].id }, 31),
        season("Autumn", "orange",
            { monthId: months[8].id }, 1,
            { monthId: months[10].id }, 30),
        season("Winter", "blue",
            { monthId: months[11].id }, 1,
            { monthId: months[1].id }, 28),
    ];

    const somalMoon = cycle("Somal", 29.5, { isMoon: true, phaseCount: 8 });

    const eras = [
        era("Absalom Reckoning (AR)", 0, 0),
    ];

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 10000,
        useYearZero: true,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: [],
        cycles: [somalMoon],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── Shire Reckoning (Middle-earth / Tolkien) ────────────────────────────────
// 365 days: 12 × 30-day months + 5 intercalary days (6 in leap years).
// Leap year: every 4 years, skip every 100 (Overlithe added).

function buildShireReckoning() {
    const leapAdj = {
        id: `adjustment-${ID()}`,
        conditions: [{ type: "divisible", value: "100, -100, 4" }],
        effect: { days: 1 },
    };

    const months = [
        month("Afteryule",  30),
        month("Solmath",    30),
        month("Rethe",      30),
        month("Astron",     30),
        month("Thrimidge",  30),
        month("Forelithe",  30),
        month("Afterlithe", 30),
        month("Wedmath",    30),
        month("Halimath",   30),
        month("Winterfilth",30),
        month("Blotmath",   30),
        month("Foreyule",   30),
    ];

    const ic = [
        intercalary("2 Yule",       1, "start",         { skipWeekdays: true }),
        intercalary("1 Lithe",      1, months[5].id,    { skipWeekdays: true }),
        intercalary("Mid-year's Day", 1, months[5].id,  { skipWeekdays: true, adjustments: [leapAdj] }),
        intercalary("2 Lithe",      1, months[5].id,    { skipWeekdays: true }),
        intercalary("1 Yule",       1, null,            { skipWeekdays: true }),
    ];

    const weekdays = [
        weekday("Sterday"),
        weekday("Sunday"),
        weekday("Monday"),
        weekday("Trewsday"),
        weekday("Hevensday"),
        weekday("Mersday"),
        weekday("Highday"),
    ];

    const seasons = [
        season("Spring", "green",  { monthId: months[2].id },  1, { monthId: months[4].id },  30),
        season("Summer", "yellow", { monthId: months[5].id },  1, { monthId: months[7].id },  30),
        season("Autumn", "orange", { monthId: months[8].id },  1, { monthId: months[10].id }, 30),
        season("Winter", "blue",   { monthId: months[11].id }, 1, { monthId: months[1].id },  30),
    ];

    const moonCycle = cycle("Moon", 29.53, { isMoon: true, phaseCount: 8 });

    const eras = [
        era("Shire Reckoning (SR)", 0, 0),
    ];

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 2000,
        useYearZero: true,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: ic,
        cycles: [moonCycle],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── French Republican Calendar ──────────────────────────────────────────────
// 365 days: 12 × 30-day months + 5 (or 6) complementary days.
// 10-day weeks (décades). Leap day: Sextile every 4 years (approximation).

function buildFrenchRepublican() {
    const leapAdj = {
        id: `adjustment-${ID()}`,
        conditions: [{ type: "divisible", value: "400, -100, 4" }],
        effect: { days: 1 },
    };

    const months = [
        month("Vendémiaire",  30),
        month("Brumaire",     30),
        month("Frimaire",     30),
        month("Nivôse",       30),
        month("Pluviôse",     30),
        month("Ventôse",      30),
        month("Germinal",     30),
        month("Floréal",      30),
        month("Prairial",     30),
        month("Messidor",     30),
        month("Thermidor",    30),
        month("Fructidor",    30),
    ];

    const ic = [
        intercalary("Jours complémentaires", 5, null, { skipWeekdays: true, adjustments: [leapAdj] }),
    ];

    const weekdays = [
        weekday("Primidi"),
        weekday("Duodi"),
        weekday("Tridi"),
        weekday("Quartidi"),
        weekday("Quintidi"),
        weekday("Sextidi"),
        weekday("Septidi"),
        weekday("Octidi"),
        weekday("Nonidi"),
        weekday("Décadi"),
    ];

    const seasons = [
        season("Autumn",  "orange", { monthId: months[0].id }, 1, { monthId: months[2].id }, 30),
        season("Winter",  "blue",   { monthId: months[3].id }, 1, { monthId: months[5].id }, 30),
        season("Spring",  "green",  { monthId: months[6].id }, 1, { monthId: months[8].id }, 30),
        season("Summer",  "yellow", { monthId: months[9].id }, 1, { monthId: months[11].id }, 30),
    ];

    const eras = [
        era("Republican Era", 0, 0),
    ];

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 500,
        useYearZero: false,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: ic,
        cycles: [],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── Ancient Egyptian Civil Calendar ─────────────────────────────────────────
// 365 days: 12 × 30-day months + 5 epagomenal days. No leap year.
// 3 seasons of 4 months. 10-day weeks (decans).

function buildEgyptianCivil() {
    const months = [
        month("Thoth",     30),
        month("Phaophi",   30),
        month("Athyr",     30),
        month("Choiak",    30),
        month("Tybi",      30),
        month("Mechir",    30),
        month("Phamenoth", 30),
        month("Pharmuthi", 30),
        month("Pachons",   30),
        month("Payni",     30),
        month("Epiphi",    30),
        month("Mesori",    30),
    ];

    const ic = [
        intercalary("Epagomenal Days", 5, null, { skipWeekdays: true }),
    ];

    const weekdays = [
        weekday("Day 1"),
        weekday("Day 2"),
        weekday("Day 3"),
        weekday("Day 4"),
        weekday("Day 5"),
        weekday("Day 6"),
        weekday("Day 7"),
        weekday("Day 8"),
        weekday("Day 9"),
        weekday("Day 10"),
    ];

    const seasons = [
        season("Akhet (Inundation)", "blue",
            { monthId: months[0].id }, 1,
            { monthId: months[3].id }, 30),
        season("Peret (Growth)", "green",
            { monthId: months[4].id }, 1,
            { monthId: months[7].id }, 30),
        season("Shemu (Harvest)", "yellow",
            { monthId: months[8].id }, 1,
            { monthId: months[11].id }, 30),
    ];

    const eras = [];

    return {
        calendarType: "solar",
        startYear: 0,
        endYear: 5000,
        useYearZero: true,
        absoluteStart: 0,
        secondsInMinute: 60,
        minutesInHour: 60,
        hoursInDay: 24,
        wrapWeekdays: true,
        weekdayOffset: 0,
        weekdays,
        months,
        intercalary: ic,
        cycles: [],
        seasons,
        eras,
        useNamedYears: false,
        namedYears: [],
        namedYearsOffset: 0,
    };
}

// ─── Template registry ───────────────────────────────────────────────────────

export const CALENDAR_TEMPLATES = [
    {
        key: "gregorian",
        label: "Gregorian Calendar",
        description: "Standard real-world calendar — 12 months, 365/366 days, Gregorian leap rules.",
        icon: "calendar",
        build: buildGregorian,
    },
    {
        key: "harptos",
        label: "Calendar of Harptos",
        description: "Forgotten Realms (D&D) — 12×30-day months + 5 festival days, 10-day weeks.",
        icon: "calendar",
        build: buildHarptos,
    },
    {
        key: "greyhawk",
        label: "Greyhawk Calendar",
        description: "Greyhawk (D&D) — 12×28-day months + 4 festival weeks, two moons.",
        icon: "calendar",
        build: buildGreyhawk,
    },
    {
        key: "exandria",
        label: "Exandrian Calendar",
        description: "Critical Role — 11 months, 328 days, two moons (Catha & Ruidus).",
        icon: "calendar",
        build: buildExandria,
    },
    {
        key: "golarion",
        label: "Golarion Calendar",
        description: "Pathfinder — Gregorian-like, 12 months, 7-day weeks, leap every 8 years.",
        icon: "calendar",
        build: buildGolarion,
    },
    {
        key: "shire",
        label: "Shire Reckoning",
        description: "Middle-earth (Tolkien) — 12×30-day months + Yule & Lithe intercalary days.",
        icon: "calendar",
        build: buildShireReckoning,
    },
    {
        key: "french_republican",
        label: "French Republican Calendar",
        description: "Revolutionary France — 12×30-day months, 10-day décades, complementary days.",
        icon: "calendar",
        build: buildFrenchRepublican,
    },
    {
        key: "egyptian_civil",
        label: "Egyptian Civil Calendar",
        description: "Ancient Egypt — 12×30-day months, 5 epagomenal days, 3 seasons, 10-day weeks.",
        icon: "calendar",
        build: buildEgyptianCivil,
    },
];
