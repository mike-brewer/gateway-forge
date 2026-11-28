import { useCallback, useMemo, useState } from "react";
import { Column, Icon } from "../common/dom";
import { motion } from 'motion/react';






export const MenuSection = ({ index, bottomBorder = false, children, colors, bg, label }) => {
    return (
        <Column style={{
            padding: '0px 0px',
            borderBottom: bottomBorder ? `1px solid ${colors?.bg3}` : 'none',
            background: bg || 'inherit',
        }}>
            {label && (
                <div style={{
                    padding: '2px 12px 4px',
                    fontSize: '0.68em',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: colors?.text_dark,
                    opacity: 0.7,
                    userSelect: 'none',
                }}>
                    {label}
                </div>
            )}
            {children}
        </Column>
    );
};

export const MenuOption = ({ index, label, icon, backupIcon, icon2, color, iconColor, action, action2, colors, style, selected, hvBg, ignoreSelectedBg }) => {
    const [hover, setHover] = useState(false);

    const activeColor = selected
        ? (color || colors?.blue)
        : color || (hover ? colors?.text : colors?.text_dark);

    const combinedStyle = useMemo(() => ({
        position: 'relative',
        cursor: 'pointer',
        background: (selected && !ignoreSelectedBg) ? colors?.bg2 : (hover ? hvBg || colors?.bg2 : 'transparent'),
        color: activeColor,
        padding: '0px 10px 0px 8px',
        minHeight: 30,
        alignItems: 'center',
        transition: 'background 0.15s, color 0.15s',
        fontSize: '0.88em',
        display: 'flex',
        flexDirection: 'row',
        gap: 8,
        ...style
    }), [colors, hover, style, selected, hvBg, ignoreSelectedBg, color, activeColor]);

    const handleAction2 = useCallback((e) => {
        e.stopPropagation();
        if (action2) action2(e);
    }, [action2]);

    const accentBar = selected && !ignoreSelectedBg ? (
        <div style={{
            position: 'absolute',
            left: 0,
            top: '20%',
            bottom: '20%',
            width: 2.5,
            borderRadius: 2,
            background: colors?.blue,
        }} />
    ) : null;

    return (
        <motion.div
            initial={{ opacity: 0, x: 4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 6 }}
            transition={{ duration: 0.22, delay: (index ?? 0) * 0.018 }}
            style={combinedStyle}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onClick={action}
        >
            {accentBar}
            {(icon || backupIcon) && (
                <Icon
                    value={icon}
                    value2={backupIcon}
                    size='1.05em'
                    color={iconColor || activeColor}
                    selected={selected || hover}
                    fillOnHover={true}
                />
            )}
            <div style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {label}
            </div>
            {icon2 && (
                <Icon
                    value={icon2}
                    size='1em'
                    color={iconColor || activeColor}
                    onClick={handleAction2}
                    selected={selected || hover}
                />
            )}
        </motion.div>
    );
};