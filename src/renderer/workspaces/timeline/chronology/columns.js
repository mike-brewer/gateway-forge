// ── chronology column definitions ─────────────────────────────────────────────

export const COLUMN_DEFS = {
    name:        { id: 'name',        name: 'Name',        width: 180, removable: false },
    startDate:   { id: 'startDate',   name: 'Start',       width: 220 },
    endDate:     { id: 'endDate',     name: 'End',         width: 220 },
    calendars:   { id: 'calendars',   name: 'Calendars',   width: 160 },
    groups:      { id: 'groups',      name: 'Groups',      width: 160 },
    description: { id: 'description', name: 'Description', width: 260 },
};

export const DEFAULT_COLUMNS = [
    { ...COLUMN_DEFS.name },
    { ...COLUMN_DEFS.description },
    { ...COLUMN_DEFS.startDate },
    { ...COLUMN_DEFS.endDate },
    { ...COLUMN_DEFS.calendars },
    { ...COLUMN_DEFS.groups },
];

// All columns available for adding — keyed by id
export const AVAILABLE_COLUMNS = Object.values(COLUMN_DEFS);
