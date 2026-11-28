import { useCallback } from "react";
import { Icon, Row } from "../../common/dom";
import { useMenuStore } from "../../stores/useMenuStore";
import { CARD_TYPES } from "./canvasHelpers";


const MODES = { SELECT: 'select', PAN: 'pan', EDGE: 'edge' };

export const CanvasControlBar = ({ colors, mode, setMode, addCardAtWorld, panRef, zoomRef, hostRef }) => {

    const openAddMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const el = hostRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        const wx = (cx - panRef.current.x) / zoomRef.current;
        const wy = (cy - panRef.current.y) / zoomRef.current;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                {
                    bottomBorder: true,
                    options: [
                        { label: 'Note',      icon: 'snippet',   action: () => addCardAtWorld(CARD_TYPES.NOTE,      wx - 100, wy - 70) },
                        { label: 'Reference', icon: 'entity',    action: () => {
                            openMenu('select-entity-menu', {
                                type: 'select-entity-menu',
                                position: { x: e.clientX, y: e.clientY },
                                onSelectEntity: (ent) => {
                                    addCardAtWorld(CARD_TYPES.REFERENCE, wx - 100, wy - 70, { referenceId: ent.id });
                                    useMenuStore.getState().closeGroup('select-entity-menu');
                                },
                            });
                        }},
                        { label: 'Image',     icon: 'image',     action: () => addCardAtWorld(CARD_TYPES.IMAGE,     wx - 100, wy - 70) },
                        { label: 'Video',     icon: 'video',     action: () => addCardAtWorld(CARD_TYPES.VIDEO,     wx - 100, wy - 70) },
                        { label: 'Web Embed', icon: 'web_embed', action: () => addCardAtWorld(CARD_TYPES.WEB,       wx - 100, wy - 70) },
                    ],
                },
                {
                    bottomBorder: true,
                    options: [
                        { label: 'Group', icon: 'folder', action: () => addCardAtWorld(CARD_TYPES.GROUP, wx - 100, wy - 70) },
                    ],
                },
                {
                    bottomBorder: false,
                    options: [
                        { label: 'Connection', icon: 'arrow_right', action: () => {
                            setMode(MODES.EDGE);
                            useMenuStore.getState().closeAll();
                        }},
                    ],
                },
            ],
        });
    }, [addCardAtWorld, panRef, zoomRef, hostRef, setMode]);

    return (
        <Row style={{
            position: 'absolute', zIndex: 50, bottom: 10,
            left: '50%', transform: 'translateX(-50%)', gap: 6,
            pointerEvents: 'auto',
        }}>
            {/* mode buttons */}
            <Row
                style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden' }}
                onPointerDown={(e) => e.stopPropagation()}
            >
                <Icon value='select' size='1.2em' style={{ padding: 6 }}
                    hvBg={colors?.bg3} fillOnHover={true}
                    selected={mode === MODES.SELECT}
                    onClick={() => setMode(MODES.SELECT)}
                    title="Select / Move"
                />
                <Icon value='pan' size='1.2em' style={{ padding: 6 }}
                    hvBg={colors?.bg3} fillOnHover={true}
                    selected={mode === MODES.PAN}
                    onClick={() => setMode(MODES.PAN)}
                    title="Pan canvas"
                />
                <Icon
                    value={mode === MODES.EDGE ? 'close' : 'relation'}
                    size='1.2em' style={{ padding: 6 }}
                    hvBg={colors?.bg3} fillOnHover={true}
                    selected={mode === MODES.EDGE}
                    color={mode === MODES.EDGE ? colors?.red : undefined}
                    onClick={() => setMode(mode === MODES.EDGE ? MODES.SELECT : MODES.EDGE)}
                    title={mode === MODES.EDGE ? 'Cancel connection' : 'Add connection'}
                />
            </Row>

            {/* add card button */}
            {mode !== MODES.EDGE && (
                <Row
                    style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden' }}
                    onPointerDown={(e) => e.stopPropagation()}
                >
                    <Icon value='add' size='1.2em' style={{ padding: 6 }}
                        hvBg={colors?.bg3} fillOnHover={true}
                        onClick={openAddMenu} title="Add card"
                    />
                </Row>
            )}
        </Row>
    );
};
