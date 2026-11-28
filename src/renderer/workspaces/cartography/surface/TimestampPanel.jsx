// src/renderer/workspaces/cartography/surface/TimestampPanel.jsx
//
// Floating panel shown in the top-right corner of the cartography workspace
// when a selected map object (location, region, road) has timestamps enabled.
// Lists every timestamp snapshot with its date, highlights the currently-active
// one, and allows jumping to any timestamp date.

import { useMemo, useState } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../common/dom";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useStateStore } from "../../../stores/useStateStore";
import { hasTimestamps } from "./utils/timestamps";
import { toDisplayYear } from "../../calendar/utils/structure";

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * Extract the collection item from mapLayers that matches the selected object.
 * Returns `null` if not found.
 */
function findSelectedItem(selected, allLayers) {
  const key = selected?.region ? "region" : selected?.road ? "road" : selected?.location ? "location" : null;
  if (!key) return null;
  const id = selected[key]?.id;
  if (!id) return null;
  for (const layer of allLayers || []) {
    const found = layer?.collection?.find((i) => i.id === id);
    if (found) return found;
  }
  return null;
}

/**
 * Format a timestamp date for display.
 * Uses the calendar's month names when available.
 */
function formatTimestampDate(ts, calendar) {
  const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
  const d = ts.date;
  if (!d) return `abs ${ts.abs}`;

  if (ts.date?.intercalaryId) {
    const ic = calendar?.data?.intercalary?.find((p) => p.id === ts.date.intercalaryId);
    const name = ic?.name ?? "Intercalary";
    return `${d.day} ${name}, ${toDisplayYear(calendar, d.year)}`;
  }

  const monthName = months[d.month]?.name ?? `Month ${(d.month ?? 0) + 1}`;
  return `${d.day} ${monthName}, ${toDisplayYear(calendar, d.year)}`;
}

/**
 * Determine which timestamp is currently "active" — the latest whose
 * abs ≤ currentAbs.  Returns the abs value, or null.
 */
function getActiveAbs(timestamps, currentAbs) {
  if (!timestamps || currentAbs == null) return null;
  for (let i = timestamps.length - 1; i >= 0; i--) {
    if (timestamps[i].abs <= currentAbs) return timestamps[i].abs;
  }
  // Before all timestamps — clamped to first
  return timestamps.length > 0 ? timestamps[0].abs : null;
}

// ── label for the selected object type ────────────────────────────────────────

function getSelectedLabel(selected) {
  if (selected?.region) return "Region";
  if (selected?.road) return "Path";
  if (selected?.location) return "Location";
  return "Object";
}

// ── component ─────────────────────────────────────────────────────────────────

export const TimestampPanel = ({ selected, allLayers, calendar, currentAbs, layoutIndex, colors }) => {
  // Find the live item from layers so we get up-to-date timestamps
  const item = useMemo(
    () => findSelectedItem(selected, allLayers),
    [selected, allLayers]
  );

  // Get entity name for the header
  const entityId = item?.entityId;
  const entityName = useEntitiesStore((s) => s.byId[entityId]?.name);

  if (!item || !hasTimestamps(item)) return null;

  const timestamps = item.timestamps;
  const activeAbs = getActiveAbs(timestamps, currentAbs);
  const label = getSelectedLabel(selected);

  const onJumpToDate = (ts) => {
    const updateLayout = useStateStore.getState().updateLayout;
    if (!ts.date) return;
    const datePayload = ts.date.intercalaryId
      ? { day: ts.date.day, intercalaryId: ts.date.intercalaryId, year: ts.date.year }
      : { day: ts.date.day, month: ts.date.month, year: ts.date.year };
    updateLayout(layoutIndex, { date: datePayload });
  };

  return (
    <Column
      style={{
        position: "absolute",
        top: 45,
        right: 5,
        borderRadius: 5,
        zIndex: 5,
        background: colors?.bg2,
        overflow: "hidden",
        gap: 0,
        minWidth: 180,
        maxWidth: 260,
        maxHeight: 320,
        pointerEvents: "auto",
      }}
    >
      {/* Header */}
      <Row
        style={{
          alignItems: "center",
          background: colors?.bg3,
          padding: "4px 8px",
          gap: 4,
        }}
      >
        <Icon value="time" size="1em" fillOnHover={true} selected={true} />
        <b style={{ color: colors?.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginLeft: 3 }}>
          Timestamps
        </b>
        <GSpacer />
        <span style={{ color: colors?.faded, fontSize: "0.85em" }}>
          {timestamps.length}
        </span>
      </Row>

      {/* List */}
      <Column
        style={{
          overflowY: "auto",
          padding: "4px 0",
          gap: 0,
          fontSize: '0.85em'
        }}
      >
        {timestamps.map((ts, i) => {
            const isActive = ts.abs === activeAbs;
            return <TimestampItem key={'ts-item-'+i} ts={ts} isActive={isActive} onJumpToDate={onJumpToDate} colors={colors} calendar={calendar} />;
        })}
      </Column>
      <HSpacer size={2} />
    </Column>
  );
};




const TimestampItem = ({ ts, isActive, onJumpToDate, colors, calendar }) => {
    const [hover, setHover] = useState(false);

    return <Row
        key={ts.abs}
        onClick={() => onJumpToDate(ts)}
        style={{
            padding: "3px 8px",
            alignItems: "center",
            gap: 6,
            cursor: "pointer",
            background: (isActive) ? colors?.bg1 : hover ? colors?.bg1 : "transparent",
            borderLeft: isActive ? `3px solid ${colors?.blue}` : "2px solid transparent",
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        className="timestamp-row transition">
        
        <span style={{ color: colors?.text }}>
            {formatTimestampDate(ts, calendar)}
        </span>
        <GSpacer />
        {isActive && (
            <span style={{ color: colors?.accent, fontSize: "0.8em" }}>●</span>
        )}
    </Row>
};