import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useThemeStore } from "../stores/useThemeStore";
import { useColorManagement } from "../utils/hooks/useColorManagement";
import { Icon, Row } from "./dom";
import { useMenuStore } from "../stores/useMenuStore";
import { useStateStore } from "../stores/useStateStore";
import { toDisplayYear, fromDisplayYear, clampYear } from "../workspaces/calendar/utils/structure";








export const Input = forwardRef(({ value, onChange, onBlur, label, className="", style, blurOnEnter, ...props }, ref) => {
    const [val, setVal] = useState(value || "");
    const colors = useThemeStore((s) => s.getColors());
    const fontFamily = useStateStore((s) => s.state?.ui?.fontFamily);

    useEffect(() => {
        setVal(value ?? "");
    }, [value]);
    
    const handleChange = useCallback((e) => {
        let newVal = e.target.value;
        setVal(newVal);
        if (onChange) onChange(newVal);
    }, [onChange]);

    const handleBlur = useCallback(() => {
        if (props.type === "number") {
            const n = val === "" ? 0 : Number(val);
            if (!Number.isFinite(n)) return;

            const normalized = onBlur?.(n);
            if (normalized !== undefined) setVal(normalized ?? "");
            return;
        }

        const normalized = onBlur?.(val);
        if (normalized !== undefined) setVal(normalized ?? "");
    }, [onBlur, props.type, val]);


    const handleMouseDown = useCallback((e) => {
        // prevent parent elements from stealing focus
        e.stopPropagation();
        props?.onMouseDown?.(e);
    }, [props?.onMouseDown]);

    const handleClick = useCallback((e) => {
        // prevent parent elements from stealing focus
        e.stopPropagation();
        props?.onClick?.(e);
    }, [props?.onClick]);

    return <input ref={ref} {...props} className={className} 
        style={{ background: colors?.bg, borderRadius: 3, border: `1px solid ${colors?.bg3}`, color: colors?.text, fontSize: '1em', 
            fontFamily: fontFamily || 'Rajdhani', padding: '0px 5px', outline: 'none', ...style }} 
        value={val} onChange={handleChange} onBlur={handleBlur} onKeyDown={(e) => {
            if (blurOnEnter && e.key === 'Enter') {
                e.target.blur();
            }
        }} onMouseDown={handleMouseDown} onClick={handleClick} />;
});




export const ColorInput = ({ value, onSelect, onBlur, height = 20, width = 20, style }) => {
    const colors = useThemeStore((s) => s.getColors());
    const inputRef = useRef(null);
    const [val, setVal] = useState(value || "");

    useColorManagement(colors, value, setVal);

    const openCustomMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu("color-selection-menu", {
            type: "color-selection-menu",
            position: { x: e.clientX, y: e.clientY },
            onSelectColor: (newColor) => {
                setVal(newColor);
                onSelect?.(newColor);
            },
            onRemove: () => {
                setVal("");
                onSelect?.(null);
            }
        });
    }, [onSelect]);

    const openNativePicker = useCallback((e) => {
        const el = inputRef.current;
        if (!el) return;

        // keep native input in sync
        el.value = val;

        // open picker
        el.click(e);
        el.focus();
    }, [val]);

    const onNativeChange = useCallback((e) => {
        const newValue = e.target.value;
        setVal(newValue);
        onSelect?.(newValue);
    }, [onSelect]);

    const onNativeBlur = useCallback((e) => {
        const newValue = e.target.value;
        setVal(newValue);
        onBlur?.(newValue);
    }, [onBlur]);

    const onMouseDown = useCallback((e) => {
        // stop everything from bubbling to parent menus, etc.
        e.preventDefault();
        e.stopPropagation();

        if (e.button === 2 || (e.ctrlKey && e.button === 0)) {
            // right click â†’ theme color selector
            if (onSelect) openCustomMenu(e);
        } else if (e.button === 0) {
            // left click â†’ native picker
            openNativePicker(e);
        }
    }, [openCustomMenu, openNativePicker, onSelect]);

    return <Row
        style={{ background: val, height, width, cursor: "pointer", position: "relative", flexShrink: 0, ...style }}
        onMouseDown={onMouseDown}
        onContextMenu={(e) => {
            // prevent OS/browser context menu
            e.preventDefault();
            e.stopPropagation();
        }}
        onClick={(e) => e.stopPropagation()}
        title="Left-click: native picker ¢ Right-click: theme colors">
        
        <input
            ref={inputRef}
            type="color"
            value={val}
            onChange={onNativeChange}
            onBlur={onNativeBlur}
            
            style={{
                position: "absolute",
                opacity: 0,
                width: 1,
                height: 1,
                pointerEvents: "none",
            }}
        />
    </Row>
    
};







export const DateInput = ({ calendar, value, onUpdate, colors, borderColor, bg, hvBg, padding }) => {
    const [day, setDay] = useState(value?.day || 1);
    const [month, setMonth] = useState(value?.month ?? 0);
    const [intercalaryId, setIntercalaryId] = useState(value?.intercalaryId || null);
    const [year, setYear] = useState(() => toDisplayYear(calendar, value?.year || 0));

    // Build an ordered list of selectable segments matching the calendar's layout:
    // intercalary@start â†’ month[0] â†’ intercalary@after[0] â†’ month[1] â†’ ¦ â†’ intercalary@end
    const segments = useMemo(() => {
        if (!calendar) return [];
        const monthList = calendar.data?.months || [];
        const icList = calendar.data?.intercalary || [];
        const result = [];

        for (const ic of icList) {
            if (ic.afterMonthId === 'start') result.push({ type: 'intercalary', id: ic.id, label: ic.name });
        }
        for (let mi = 0; mi < monthList.length; mi++) {
            const m = monthList[mi];
            result.push({ type: 'month', index: mi, id: m.id, label: m.name });
            for (const ic of icList) {
                if (ic.afterMonthId === m.id) result.push({ type: 'intercalary', id: ic.id, label: ic.name });
            }
        }
        for (const ic of icList) {
            if ((ic.afterMonthId ?? null) === null) result.push({ type: 'intercalary', id: ic.id, label: ic.name });
        }
        return result;
    }, [calendar?.data?.months, calendar?.data?.intercalary]);

    const currentLabel = useMemo(() => {
        if (intercalaryId) {
            const seg = segments.find(s => s.type === 'intercalary' && s.id === intercalaryId);
            return seg ? `âœ¦ ${seg.label}` : 'Intercalary';
        }
        const seg = segments.find(s => s.type === 'month' && s.index === month);
        return seg?.label || 'Month';
    }, [intercalaryId, month, segments]);

    useEffect(() => {
        setDay(value?.day || 1);
        setMonth(value?.month ?? 0);
        setIntercalaryId(value?.intercalaryId || null);
        setYear(toDisplayYear(calendar, value?.year || 0));
    }, [value, calendar?.data?.useYearZero]);

    const onSelectSegment = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('calendar-month-selection', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: segments.map(seg => ({
                ...seg,
                label: seg.type === 'intercalary' ? `âœ¦ ${seg.label}` : seg.label,
            })),
            onSelect: (seg) => {
                const internalYear = fromDisplayYear(calendar, year) ?? (value?.year || 0);
                if (seg.type === 'intercalary') {
                    setIntercalaryId(seg.id);
                    setMonth(undefined);
                    onUpdate?.({ day, intercalaryId: seg.id, year: internalYear });
                } else {
                    setMonth(seg.index);
                    setIntercalaryId(null);
                    onUpdate?.({ day, month: seg.index, year: internalYear });
                }
            }
        });
    }, [segments, day, year, onUpdate, calendar, value?.year]);

    const handleBlur = useCallback(() => {
        const internalYear = fromDisplayYear(calendar, year);
        if (internalYear === null) {
            // Year 0 not allowed ” reset to previous display value
            setYear(toDisplayYear(calendar, value?.year || 0));
            return;
        }
        const clamped = clampYear(calendar, internalYear);
        const clampedDisplay = toDisplayYear(calendar, clamped);
        if (String(year) !== String(clampedDisplay)) {
            setYear(clampedDisplay);
        }
        if (intercalaryId) {
            onUpdate?.({ day, intercalaryId, year: clamped });
        } else {
            onUpdate?.({ day, month, year: clamped });
        }
    }, [day, month, intercalaryId, year, onUpdate, calendar, value?.year]);

    return <Row style={{background: bg || colors?.bg1, borderRadius: 3, overflow: 'hidden', alignItems: 'center', flexShrink: 0}}>
        <Input type='number' value={day} onChange={setDay} onBlur={handleBlur} style={{width: 50, textAlign: 'center', border: 'none', background: 'inherit', padding}} colors={colors} />
        
        <Icon label={currentLabel} style={{padding: padding || '0px 10px', borderLeft: `2px solid ${borderColor || colors?.bg2}`, borderRight: `2px solid ${borderColor || colors?.bg2}`, flexGrow: 1}} hvBg={hvBg || colors?.bg3} fillOnHover={true} labelMarginLeft={0} 
            onClick={onSelectSegment} />
        
        <Input type='number' value={year} onChange={setYear} onBlur={handleBlur} style={{width: 70, textAlign: 'center', border: 'none', background: 'inherit', padding}} colors={colors} />
    </Row>
}



export const TimeInput = ({ calendar, value, onUpdate, colors, borderColor }) => {
    const [hour, setHour] = useState(value?.hour || 0);
    const [minute, setMinute] = useState(value?.minute || 0);
    const [second, setSecond] = useState(value?.second || 0);

    useEffect(() => {
        setHour(value?.hour || 0);
        setMinute(value?.minute || 0);
        setSecond(value?.second || 0);
    }, [value]);

    return <Row style={{borderRadius: 3, overflow: 'hidden', alignItems: 'center', flexShrink: 0, gap: 5, marginLeft: 2}}>
        {/* <div>hr</div> */}
        <Input type='number' value={hour || ''} placeholder='hh' onChange={setHour} onBlur={() => onUpdate({ hour, minute, second })} style={{width: 50, textAlign: 'center', border: 'none', background: colors?.bg1, minWidth: 0, flexGrow: 1}} colors={colors} />
        <div>:</div>
        <Input type='number' value={minute || ''} placeholder='mm' onChange={setMinute} onBlur={() => onUpdate({ hour, minute, second })} style={{width: 50, textAlign: 'center', border: 'none', background: colors?.bg1, minWidth: 0, flexGrow: 1}} colors={colors} />
        <div>:</div>
        <Input type='number' value={second || ''} placeholder='ss' onChange={setSecond} onBlur={() => onUpdate({ hour, minute, second })} style={{width: 50, textAlign: 'center', border: 'none', background: colors?.bg1, minWidth: 0, flexGrow: 1}} colors={colors} />
    </Row>
};







export const ToggleInput = ({ value, onToggle, colors, offColor, onColor, bg }) => {



    return <Row style={{width: 40, height: 20, borderRadius: 4, position: 'relative', background: bg || colors?.bg, fontSize: '0.75em', overflow: 'hidden'}} onClick={onToggle}>
        
        <Row className='transition' style={{width: 20, height: 20, cursor: 'pointer', justifyContent: 'center', alignItems: 'center', background: value ? colors?.bg3 : 'transparent', color: value ? colors?.green : colors?.bg3}}>
            On
        </Row>
        <Row className='transition' style={{width: 20, height: 20, cursor: 'pointer', justifyContent: 'center', alignItems: 'center', background: !value ? colors?.bg3 : 'transparent', color: !value ? colors?.red : colors?.bg3}}>
            Off
        </Row>
    </Row>
};