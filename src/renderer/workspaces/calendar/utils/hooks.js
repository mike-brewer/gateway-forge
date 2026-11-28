import { useCallback } from "react";
import { ID } from "../../../utils/helpers";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { toUniversalAbs } from "./structure";







export const useAddMonth = (calendar) => useCallback((e) => {
    e.stopPropagation();

    const newMonths = [...(calendar.data?.months || [])];

    newMonths.push({
        id: `month-${ID()}`,
        name: 'New Month',
        days: 30,

        adjustments: []
    });
    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            months: newMonths
        }
    });
}, [calendar]);




export const useUpdateMonth = (calendar) => useCallback((monthId, patch) => {
    const monthIndex = calendar.data?.months?.findIndex(m => m.id === monthId);
    if (monthIndex === -1) return;

    const updatedMonth = {
        ...calendar.data.months[monthIndex],
        ...patch
    };

    const newMonths = [...calendar.data.months];
    newMonths[monthIndex] = updatedMonth;

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            months: newMonths
        }
     });
}, [calendar]);



export const useDeleteMonth = (calendar) => useCallback((monthId) => {
    const monthIndex = calendar.data?.months?.findIndex(m => m.id === monthId);
    if (monthIndex === -1) return;

    const newMonths = [...calendar.data.months];
    newMonths.splice(monthIndex, 1);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            months: newMonths
        }
     });
}, [calendar]);



export const useReorderMonths = (calendar) => useCallback((sourceId, targetId) => {
    const newMonths = [...calendar.data.months];
    const sourceIndex = newMonths.findIndex(m => m.id === sourceId);
    const destinationIndex = newMonths.findIndex(m => m.id === targetId);
    if (sourceIndex === -1 || destinationIndex === -1) return;

    const [removed] = newMonths.splice(sourceIndex, 1);
    newMonths.splice(destinationIndex, 0, removed);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            months: newMonths
        }
     });
}, [calendar]);

















export const useAddWeekday = (calendar) => useCallback((e) => {
    e.stopPropagation();

    const newWeekdays = [...(calendar.data?.weekdays || [])];

    newWeekdays.push({
        id: `weekday-${ID()}`,
        name: 'New Weekday',
        abbreviation: 'NW'
    });
    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            weekdays: newWeekdays
        }
    });
}, [calendar]);




export const useUpdateWeekday = (calendar) => useCallback((weekdayId, patch) => {
    const weekdayIndex = calendar.data?.weekdays?.findIndex(m => m.id === weekdayId);
    if (weekdayIndex === -1) return;

    const updatedWeekday = {
        ...calendar.data.weekdays[weekdayIndex],
        ...patch
    };

    const newWeekdays = [...calendar.data.weekdays];
    newWeekdays[weekdayIndex] = updatedWeekday;

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            weekdays: newWeekdays
        }
     });
}, [calendar]);



export const useDeleteWeekday = (calendar) => useCallback((weekdayId) => {
    const weekdayIndex = calendar.data?.weekdays?.findIndex(m => m.id === weekdayId);
    if (weekdayIndex === -1) return;

    const newWeekdays = [...calendar.data.weekdays];
    newWeekdays.splice(weekdayIndex, 1);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            weekdays: newWeekdays
        }
     });
}, [calendar]);




export const useReorderWeekdays = (calendar) => useCallback((sourceId, targetId) => {
    const newWeekdays = [...calendar.data.weekdays];
    const sourceIndex = newWeekdays.findIndex(m => m.id === sourceId);
    const destinationIndex = newWeekdays.findIndex(m => m.id === targetId);
    if (sourceIndex === -1 || destinationIndex === -1) return;

    const [removed] = newWeekdays.splice(sourceIndex, 1);
    newWeekdays.splice(destinationIndex, 0, removed);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            weekdays: newWeekdays
        }
     });
}, [calendar]);










export const useAddIntercalary = (calendar) => useCallback((e) => {
    e.stopPropagation();

    const newIntercalary = [...(calendar.data?.intercalary || [])];

    newIntercalary.push({
        id: `intercalary-${ID()}`,
        name: 'New Intercalary Day',
        days: 1,
        afterMonthId: null,
        skipWeekdays: false,
        adjustments: []
    });
    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            intercalary: newIntercalary
         }
     });
}, [calendar]);


export const useUpdateIntercalary = (calendar) => useCallback((intercalaryId, patch) => {
    const intercalaryIndex = calendar.data?.intercalary?.findIndex(m => m.id === intercalaryId);
    if (intercalaryIndex === -1) return;

    const updatedIntercalary = {
        ...calendar.data.intercalary[intercalaryIndex],
        ...patch
    };

    const newIntercalary = [...calendar.data.intercalary];
    newIntercalary[intercalaryIndex] = updatedIntercalary;

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            intercalary: newIntercalary
         }
     });
}, [calendar]);



export const useDeleteIntercalary = (calendar) => useCallback((intercalaryId) => {
    const intercalaryIndex = calendar.data?.intercalary?.findIndex(m => m.id === intercalaryId);
    if (intercalaryIndex === -1) return;

    const newIntercalary = [...calendar.data.intercalary];
    newIntercalary.splice(intercalaryIndex, 1);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            intercalary: newIntercalary
         }
     });
}, [calendar]);



export const useReorderIntercalary = (calendar) => useCallback((sourceId, targetId) => {
    const newIntercalary = [...calendar.data.intercalary];
    const sourceIndex = newIntercalary.findIndex(m => m.id === sourceId);
    const destinationIndex = newIntercalary.findIndex(m => m.id === targetId);
    if (sourceIndex === -1 || destinationIndex === -1) return;

    const [removed] = newIntercalary.splice(sourceIndex, 1);
    newIntercalary.splice(destinationIndex, 0, removed);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            intercalary: newIntercalary
         }
     });
}, [calendar]);










export const useAddCycle = (calendar) => useCallback((e) => {
    e.stopPropagation();

    const newCycles = [...(calendar.data?.cycles || [])];

    newCycles.push({
        id: `cycle-${ID()}`,
        name: 'New Cycle',
        period: 29,
        type: 'moon',
        entityId: null,
        adjustments: []
    });

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            cycles: newCycles
         }
     });
}, [calendar]);



export const useUpdateCycle = (calendar) => useCallback((cycleId, patch) => {
    const cycleIndex = calendar.data?.cycles?.findIndex(m => m.id === cycleId);
    if (cycleIndex === -1) return;

    const updatedCycle = {
        ...calendar.data.cycles[cycleIndex],
        ...patch
    };

    const newCycles = [...calendar.data.cycles];
    newCycles[cycleIndex] = updatedCycle;

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            cycles: newCycles
         }
     });
}, [calendar]);





export const useDeleteCycle = (calendar) => useCallback((cycleId) => {
    const cycleIndex = calendar.data?.cycles?.findIndex(m => m.id === cycleId);
    if (cycleIndex === -1) return;

    const newCycles = [...calendar.data.cycles];
    newCycles.splice(cycleIndex, 1);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            cycles: newCycles
         }
     });
}, [calendar]);



export const useReorderCycles = (calendar) => useCallback((sourceId, targetId) => {
    const newCycles = [...calendar.data.cycles];
    const sourceIndex = newCycles.findIndex(m => m.id === sourceId);
    const destinationIndex = newCycles.findIndex(m => m.id === targetId);
    if (sourceIndex === -1 || destinationIndex === -1) return;

    const [removed] = newCycles.splice(sourceIndex, 1);
    newCycles.splice(destinationIndex, 0, removed);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            cycles: newCycles
         }
     });
}, [calendar]);











export const useAddSeason = (calendar) => useCallback((e) => {
    e.stopPropagation();

    const newSeasons = [...(calendar.data?.seasons || [])];

    newSeasons.push({
        id: `season-${ID()}`,
        name: 'New Season',
        color: null,
        startMonthId: null,
        startIntercalaryId: null,
        startDay: 1,
        endMonthId: null,
        endIntercalaryId: null,
        endDay: 1,
        entityId: null,
        adjustments: []
    });

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            seasons: newSeasons
         }
     });
}, [calendar]);


export const useUpdateSeason = (calendar) => useCallback((seasonId, patch) => {
    const seasonIndex = calendar.data?.seasons?.findIndex(m => m.id === seasonId);
    if (seasonIndex === -1) return;

    const updatedSeason = {
        ...calendar.data.seasons[seasonIndex],
        ...patch
    };

    const newSeasons = [...calendar.data.seasons];
    newSeasons[seasonIndex] = updatedSeason;

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            seasons: newSeasons
         }
     });
}, [calendar]);





export const useDeleteSeason = (calendar) => useCallback((seasonId) => {
    const seasonIndex = calendar.data?.seasons?.findIndex(m => m.id === seasonId);
    if (seasonIndex === -1) return;

    const newSeasons = [...calendar.data.seasons];
    newSeasons.splice(seasonIndex, 1);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            seasons: newSeasons
         }
     });
}, [calendar]);



export const useReorderSeasons = (calendar) => useCallback((sourceId, targetId) => {
    const newSeasons = [...calendar.data.seasons];
    const sourceIndex = newSeasons.findIndex(m => m.id === sourceId);
    const destinationIndex = newSeasons.findIndex(m => m.id === targetId);
    if (sourceIndex === -1 || destinationIndex === -1) return;

    const [removed] = newSeasons.splice(sourceIndex, 1);
    newSeasons.splice(destinationIndex, 0, removed);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            seasons: newSeasons
         }
     });
}, [calendar]);









export const useAddEra = (calendar) => useCallback((e) => {
    e.stopPropagation();

    const newEras = [...(calendar.data?.eras || [])];

    newEras.push({
        id: `era-${ID()}`,
        name: 'New Era',
        entityId: null,
        start: 0,
        end: 0,
        startMonth: null,
        startDay: null,
        endMonth: null,
        endDay: null,
        isStartingEra: false,
        isEndingEra: false,
        resetYear: false,
        yearOffset: 1,
        adjustments: []
    });

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            eras: newEras
         }
     });
}, [calendar]);


export const useUpdateEra = (calendar) => useCallback((eraId, patch) => {
    const eraIndex = calendar.data?.eras?.findIndex(m => m.id === eraId);
    if (eraIndex === -1) return;

    const updatedEra = {
        ...calendar.data.eras[eraIndex],
        ...patch
    };

    const newEras = [...calendar.data.eras];
    newEras[eraIndex] = updatedEra;

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            eras: newEras
         }
     });
}, [calendar]);



export const useDeleteEra = (calendar) => useCallback((eraId) => {
    const eraIndex = calendar.data?.eras?.findIndex(m => m.id === eraId);
    if (eraIndex === -1) return;

    const newEras = [...calendar.data.eras];
    newEras.splice(eraIndex, 1);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            eras: newEras
         }
     });
}, [calendar]);



export const useReorderEras = (calendar) => useCallback((sourceId, targetId) => {
    const newEras = [...calendar.data.eras];
    const sourceIndex = newEras.findIndex(m => m.id === sourceId);
    const destinationIndex = newEras.findIndex(m => m.id === targetId);
    if (sourceIndex === -1 || destinationIndex === -1) return;

    const [removed] = newEras.splice(sourceIndex, 1);
    newEras.splice(destinationIndex, 0, removed);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            eras: newEras
         }
     });
}, [calendar]);









export const useCreateEvent = (calendar) => useCallback((date) => {

    // Compute the lowest free timeline row at absDate using the same greedy
    // logic as the timeline's assignRows so newly-created events don't stack
    // on top of each other in the timeline view.

    const absDate = toUniversalAbs(calendar, {
        day: date?.day ?? 1,
        ...(date?.intercalaryId
            ? { intercalaryId: date.intercalaryId }
            : { month: date?.month ?? 0 }
        ),
        year: date?.year ?? 0
    });

    const store = useEntitiesStore.getState();
    const allEntities = store.allIds || [];
    const usedRows = new Set(
        allEntities
            .map((id) => store.byId?.[id])
            .filter((ev) => {
                if (!ev || ev.deleted_at) return false;
                if (!ev.data?.calendarIds?.includes(calendar.id)) return false;
                const evStart = ev.data?.start?.abs ?? 0;
                const evEnd   = ev.data?.end?.abs   ?? evStart;
                // overlaps if its span covers absDate
                return evStart <= absDate && evEnd >= absDate;
            })
            .map((ev) => ev.data?.timelineRows?.[calendar.id] ?? 0)
    );
    let defaultRow = 0;
    while (usedRows.has(defaultRow)) defaultRow++;

    let newEvent = {
        id: ID(),
        type: 'event',
        name: 'Unknown Event',
        data: {
            start: {
                type: 'date',
                abs: absDate,
                day: date?.day ?? 1,
                ...(date?.intercalaryId
                    ? { intercalaryId: date.intercalaryId }
                    : { month: date?.month ?? 0 }
                ),
                year: date?.year ?? 0
            },
            calendarIds: [calendar.id],
            timelineRows: { [calendar.id]: defaultRow }
        }
    };
    useEntitiesStore.getState().create(newEvent);
}, [calendar?.id]);



// ── Named Years ──

export const useAddNamedYear = (calendar) => useCallback((e) => {
    e.stopPropagation();

    const newNamedYears = [...(calendar.data?.namedYears || [])];

    newNamedYears.push({
        id: `namedyear-${ID()}`,
        name: 'New Year',
        description: '',
        color: null,
        entityId: null,
    });

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            namedYears: newNamedYears
        }
    });
}, [calendar]);


export const useUpdateNamedYear = (calendar) => useCallback((namedYearId, patch) => {
    const idx = calendar.data?.namedYears?.findIndex(m => m.id === namedYearId);
    if (idx === -1) return;

    const updated = {
        ...calendar.data.namedYears[idx],
        ...patch
    };

    const newNamedYears = [...calendar.data.namedYears];
    newNamedYears[idx] = updated;

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            namedYears: newNamedYears
        }
    });
}, [calendar]);


export const useDeleteNamedYear = (calendar) => useCallback((namedYearId) => {
    const idx = calendar.data?.namedYears?.findIndex(m => m.id === namedYearId);
    if (idx === -1) return;

    const newNamedYears = [...calendar.data.namedYears];
    newNamedYears.splice(idx, 1);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            namedYears: newNamedYears
        }
    });
}, [calendar]);


export const useReorderNamedYears = (calendar) => useCallback((sourceId, targetId) => {
    const newNamedYears = [...calendar.data.namedYears];
    const sourceIndex = newNamedYears.findIndex(m => m.id === sourceId);
    const destinationIndex = newNamedYears.findIndex(m => m.id === targetId);
    if (sourceIndex === -1 || destinationIndex === -1) return;

    const [removed] = newNamedYears.splice(sourceIndex, 1);
    newNamedYears.splice(destinationIndex, 0, removed);

    const updateEntity = useEntitiesStore.getState().update;
    updateEntity(calendar.id, {
        data: {
            ...(calendar.data || {}),
            namedYears: newNamedYears
        }
    });
}, [calendar]);