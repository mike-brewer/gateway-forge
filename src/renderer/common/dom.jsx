import { forwardRef, useMemo, useState } from "react";
import './layout.css';
import ICON from '../utils/json/icons.json';
import { useThemeStore } from "../stores/useThemeStore";
import { useTypesStore } from "../stores/useTypesStore";
import { Input } from "./input";


export const Row = forwardRef(({ children, className="", ...props }, ref) => {

    return <div ref={ref} {...props} className={`row ${className}`}>
        {children}
    </div>
});



export const Column = forwardRef(({ children, className="", ...props }, ref) => {

    return <div ref={ref} {...props} className={`column ${className}`} >
        {children}
    </div>
});







export const GSpacer = () => {
    return <div style={{ flexGrow: 1 }} />;
};


export const WSpacer = ({ size = 10 }) => {
    return <div style={{ width: size, height: '100%' }} />;
};


export const HSpacer = ({ size = 10 }) => {
    return <div style={{ height: size, width: '100%' }} />;
};















export const Icon = ({ value, value2, icon, valueOnHover, label, selected, bg, hvBg, hvColor, filledIcon, color, size = '1em', iconSize, style, fillOnHover, draggable, className, border, title, flip, labelMarginLeft, colorIconOnly, onUpdateLabel, ...props}) => {
    const [hover, setHover] = useState(false);
    const colors = useThemeStore((s) => s.getColors());

    const tIcon = useTypesStore((s) => s.types?.entity?.[value]?.icon || s.types?.relation?.[value]?.icon || s.types?.entity?.[value2]?.icon || s.types?.relation?.[value2]?.icon);
    const stIcon = useTypesStore((s) => s.types?.entity?.[value2]?.subtypes?.[value]?.icon || s.types?.relation?.[value2]?.subtypes?.[value]?.icon);


    const iconCode = useMemo(() => {
        if (icon) return icon;
        if (tIcon) return tIcon;
        if (stIcon) return stIcon;

        if (hover && valueOnHover) {
            let iconData = ICON[valueOnHover];
            if (!iconData)
                return '';
            return iconData;
        };

        let iconData = ICON[value];
        if (!iconData) {
            iconData = ICON[value2];
            if (!iconData)
                return '';
        };
        return iconData;
    }, [tIcon, stIcon, icon, value, value2, hover, fillOnHover, valueOnHover]);


    const styleObj = useMemo(() => {
        return {
            alignItems: 'center',
            justifyContent: 'center',
            cursor: draggable ? 'grab' : 'pointer',
            background: (hover || selected) ? hvBg : bg,
            color: (hover || selected) 
                    ? colorIconOnly 
                        ? colors?.text 
                        : hvColor ?? colors?.text 
                    : colorIconOnly
                        ? colors?.text_dark 
                        : color ?? colors?.text_dark,
            transition: 'background 0.2s, color 0.2s, border 0.2s',
            border,
            fontSize: size || '1em',
            flexDirection: flip ? 'row-reverse' : 'row',
            userSelect: 'none',
            overflow: 'hidden',
            flexShrink: 0,
            ...style,

        }
    }, [hvBg, bg, size, color, hvColor, style, draggable, hover, selected, colors, border, flip, colorIconOnly]);


    const iconStyles = useMemo(() => {
        return {
            fontSize: iconSize || '1.2em',
            fontWeight: 200,
            color: (hover || selected) ? hvColor ?? colors?.text : color ?? colors?.text_dark,
            transition: 'background 0.2s, color 0.2s',
            flexShrink: 0,
            overflow: 'hidden'
        };
    }, [iconSize, color, hvColor, hover, selected, colors]);


    const classString = useMemo(() => {
        let output = "";

        if (hvBg || hvColor) 
            output += "hoverable ";

        if (filledIcon || ((hover || selected) && fillOnHover)) {
            output += `filled-icon ${className ?? ""} `;
        } else {
            output += `unfilled-icon ${className ?? ""} `;
        }
        return output;
    }, [hover, fillOnHover, className, hvBg, hvColor, selected, filledIcon]);



    return <Row className={classString} {...props} style={styleObj} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} draggable={draggable} title={title}>
        <span className={`material-symbols-rounded`} style={iconStyles}>
            {iconCode}
        </span>


        {label && <IconLabel editable={onUpdateLabel} label={label} onUpdate={onUpdateLabel} labelMarginLeft={labelMarginLeft} />}

    </Row>
};




const IconLabel = ({editable, label, onUpdate, labelMarginLeft}) => {


    if (editable) {
        return <Input value={label} onBlur={onUpdate} style={{marginLeft: labelMarginLeft ?? 5, width: 150}} />
    };

    return <div style={{ marginLeft: labelMarginLeft ?? 5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</div>
};

