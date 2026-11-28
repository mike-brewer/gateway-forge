import { useMemo } from "react";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import { Column } from "../../../common/dom";

export const GraphSection = ({ section, colors }) => {
  const columns = Array.isArray(section?.columns) ? section.columns : [];
  const rows = Array.isArray(section?.rows) ? section.rows : [];

  // Only graph columns that have a usable name (fallback to "Col N")
  const colKeys = useMemo(() => {
    return columns.map((c, i) => ({
      id: c?.id,
      name: (c?.name ?? "").trim() || `Col ${i + 1}`,
    }));
  }, [columns]);

  // Build recharts-friendly rows:
  // [{ x: 1, "Header A": 4, "Header B": 5, ...}, ...]
  const chartData = useMemo(() => {
    if (!rows.length || !colKeys.length) return [];

    return rows.map((row, rIdx) => {
      const obj = { x: rIdx + 1 };

      for (let i = 0; i < colKeys.length; i++) {
        const { id: colId, name } = colKeys[i];
        if (!colId) continue;

        const raw = row?.cells?.[colId];

        // parse numeric strings; keep null if not a number so the line breaks cleanly
        const n = raw === "" || raw == null ? null : Number(raw);
        obj[name] = Number.isFinite(n) ? n : null;
      }

      return obj;
    });
  }, [rows, colKeys]);

  // IMPORTANT: if headers repeat, recharts keys collide.
  // De-dupe names to stable unique keys: "Temp", "Temp (2)", etc.
  const seriesKeys = useMemo(() => {
    const seen = new Map();
    return colKeys.map(({ name }) => {
      const count = (seen.get(name) || 0) + 1;
      seen.set(name, count);
      return count === 1 ? name : `${name} (${count})`;
    });
  }, [colKeys]);

  // Remap chartData to use unique series keys if duplicates exist
  const chartDataSafe = useMemo(() => {
    if (!chartData.length) return [];

    // If no duplicates, avoid extra work
    const hasDupes = new Set(seriesKeys).size !== seriesKeys.length;
    if (!hasDupes) return chartData;

    // Build from original columns again with unique names
    return rows.map((row, rIdx) => {
      const obj = { x: rIdx + 1 };
      const seen = new Map();

      for (let i = 0; i < colKeys.length; i++) {
        const { id: colId, name } = colKeys[i];
        if (!colId) continue;

        const count = (seen.get(name) || 0) + 1;
        seen.set(name, count);
        const key = count === 1 ? name : `${name} (${count})`;

        const raw = row?.cells?.[colId];
        const n = raw === "" || raw == null ? null : Number(raw);
        obj[key] = Number.isFinite(n) ? n : null;
      }

      return obj;
    });
  }, [chartData, rows, colKeys, seriesKeys]);

  const hasData = chartDataSafe.length > 0;

  const colorsArray = [
    colors?.green,
    colors?.blue,
    colors?.orange,
    colors?.red,
    colors?.violet,
    colors?.teal,
    colors?.pink,
  ].filter(Boolean);

  return (
    <Column style={{ flexGrow: 1, minHeight: 220 }}>
      {!hasData ? (
        <div style={{ opacity: 0.7, padding: 10 }}>No table data to graph.</div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
            <LineChart
                data={chartDataSafe}
                margin={{ top: 10, right: 20, left: -10, bottom: 10 }}
                style={{ outline: "none", background: colors?.bg1, borderRadius: 5 }}
            >
                <CartesianGrid strokeDasharray="3 3" stroke={colors?.border} />

                <XAxis
                    dataKey="x"
                    stroke={colors?.text}
                    tick={{ fill: colors?.text, fontSize: 12 }}
                    axisLine={{ stroke: colors?.text_dark }}
                    tickLine={{ stroke: colors?.text_dark }}
                />

                <YAxis
                    stroke={colors?.text}
                    tick={{ fill: colors?.text, fontSize: 12 }}
                    axisLine={{ stroke: colors?.text_dark }}
                    tickLine={{ stroke: colors?.text_dark }}
                />

                <Tooltip
                    cursor={{ stroke: colors?.border, strokeWidth: 1 }}
                    contentStyle={{
                        background: colors?.bg2,
                        border: `1px solid ${colors?.border}`,
                        borderRadius: 8,
                        color: colors?.text,
                    }}
                    labelStyle={{ color: colors?.text, fontWeight: 600 }}
                    itemStyle={{ color: colors?.text }}
                />

                <Legend wrapperStyle={{ color: colors?.text, fontSize: "1em" }} />

                {seriesKeys.map((name, i) => (
                    <Line
                        key={name}
                        type="monotone"
                        dataKey={name}
                        stroke={colorsArray[i % colorsArray.length] || colors?.accent}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4 }}
                        connectNulls={false}
                        animationDuration={600}
                        animationBegin={0}
                        animationEasing="ease-out"
                    />
                ))}
            </LineChart>
        </ResponsiveContainer>
      )}
    </Column>
  );
};
