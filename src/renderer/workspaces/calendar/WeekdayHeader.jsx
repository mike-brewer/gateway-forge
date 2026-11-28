import React, { useMemo } from "react";





export const WeekdayHeader = React.memo(function WeekdayHeader({ weekday, colors, compact, dense }) {
    const style = useMemo(() => ({
        fontWeight: 600,
        textAlign: "center",
        padding: dense ? "1px 0" : compact ? "1px 0" : "2px 0",
        color: colors?.text_dark,
        fontSize: dense ? '0.55em' : compact ? '0.7em' : undefined,
    }), [colors?.text_dark, compact, dense]);

    return <th style={style}>{(weekday.name || "").slice(0, (compact || dense) ? 1 : 3)}</th>;
});
