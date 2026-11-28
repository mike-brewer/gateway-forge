import React, { useState } from "react";
import { Icon, Row } from "../../common/dom";
import { motion } from 'motion/react';



const BAR_STRIP_H  = 5;




export const EventBar = React.memo(function EventBar({ event, left, top, barWidth, color, colors, startLabel, endLabel, showName = true, rowHeight = 60, onDragStart, onResizeEnd, isDragged, onContextMenu, index, isSelected }) {
    const [hover, setHover] = useState(false);
    const isPoint  = event.data?.end == null;
    const clampedW = Math.max(isPoint ? 8 : 12, barWidth);
    const isDoc    = event._sourceType === 'document';

    const accent     = color ?? colors?.blue ?? '#367ace';
    const dateString = startLabel
        ? (endLabel && endLabel !== startLabel ? `${startLabel} – ${endLabel}` : startLabel)
        : null;

    // Vertical padding scales with rowHeight so bars fill each row nicely
    const vPad = rowHeight <= 18 ? 2 : rowHeight <= 36 ? 3 : 4;
    const barH = rowHeight - vPad * 2;

    // Dense view: just a solid colored pill — no text content
    const isDense = !showName;

    // When the bar starts off-screen to the left, shift the label block right so
    // it stays visible at the left edge of the timeline container.
    const textOffset = Math.max(0, -left);

    const docLabel = isDoc && event._parentName ? ` — ${event._parentName}` : '';
    const eventTitle = `${event.name}${docLabel}\n\n${startLabel || ''}\n${endLabel}`






    return (
        <motion.div
            title={eventTitle}
            onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); onDragStart?.(event, e); }}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: index * 0.05 }}

            onContextMenu={(e) => { e.stopPropagation(); onContextMenu?.(e, event); }}
            style={{
                position:  'absolute',
                left,
                top:       top + vPad,
                width:     clampedW,
                height:    barH,
                borderRadius: isDense ? barH / 2 : 3,
                //overflow:  'hidden',
                cursor:    isDragged ? 'grabbing' : 'grab',
                boxSizing: 'border-box',
                boxShadow: isDense ? 'none' : '0 1px 4px rgba(0,0,0,0.28)',
                background: isDense
                    ? (isDoc ? accent + '55' : accent + 'cc')
                    : `${colors?.bg2 ?? '#1e1e1e'}aa`,
                border:    isDense
                    ? `1px ${isDoc ? 'dashed' : 'solid'} ${accent}`
                    : isSelected
                        ? `1px ${isDoc ? 'dashed' : 'solid'} ${accent}`
                        : `1px ${isDoc ? 'dashed' : 'solid'} ${accent}${isDoc ? '88' : '44'}`,
                zIndex:    isDragged ? 10 : isSelected ? 5 : 2,
            }}>
            {!isDense && (
                <>
                    {/* ── thin colored strip at top ───────────────────────── */}
                    <div style={{
                        height: isDoc ? BAR_STRIP_H / 2 : BAR_STRIP_H,
                        background: accent,
                        flexShrink: 0,
                        borderTopLeftRadius: 3,
                        borderTopRightRadius: 3,
                        opacity: 0.8
                    }} />

                    {/* ── name + dates ─────────────────────────────────── */}
                    <div style={{
                        padding:     '3px 6px 0',
                        transform:   textOffset > 0 ? `translateX(${textOffset}px)` : undefined,
                    }}>
                        <Row style={{alignItems: 'center'}}>
                            <Icon value={isDoc ? 'document' : (event?.subtype || event.type)} size='0.9em' fillOnHover={true} hvColor={accent} style={{marginRight: 4}} selected={true} />
                            <div style={{
                                fontSize:     rowHeight <= 36 ? '0.8em' : '0.9em',
                                fontWeight:   600,
                                lineHeight:   '1.25',
                                color:        colors?.text ?? '#e0e0e0',
                                whiteSpace:   'nowrap'
                            }}>
                                {event.name}
                            </div>
                        </Row>

                        {dateString && (
                            <div style={{
                                fontSize:     '0.8em',
                                lineHeight:   '1.3',
                                color:        colors?.text_dark ?? '#888',
                                whiteSpace:   'nowrap',
                                marginTop:    2,
                            }}>
                                {dateString}
                            </div>
                        )}
                    </div>
                </>
            )}

            {!isDense && (
                <div
                    onMouseEnter={() => setHover(true)}
                    onMouseLeave={() => setHover(false)}
                    onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); onResizeEnd?.(event, e); }}
                    style={{
                        position: 'absolute',
                        right: 0, top: 0,
                        width: 5, height: '100%',
                        cursor: 'ew-resize',
                        zIndex: 3,
                        background: hover && accent,
                        borderTopRightRadius: 3,
                        transition: 'background 0.2s',
                    }}
                />
            )}
        </motion.div>
    );
});
