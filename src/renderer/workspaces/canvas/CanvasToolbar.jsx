import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useHistory } from "../../utils/history";




export const CanvasToolbar = ({
    colors,
    showControls, onToggleControls,
    showMinimap, onToggleMinimap,
    onZoomToFit,
}) => {
    const { undo, redo, canUndo, canRedo } = useHistory();

    return <Column style={{position: 'absolute', top: 0, left: 0, right: 0, pointerEvents: 'none', zIndex: 50, fontSize: '0.9em'}}>
        <Row style={{margin: 5, gap: 5}}>
            {/* controls panel toggle */}
            <Row style={{background: colors?.bg2, borderRadius: 5, pointerEvents: 'all', overflow: 'hidden'}}
                onPointerDown={(e) => e.stopPropagation()}>
                <Icon value='controls' size='1.2em' style={{padding: 5}}
                    hvBg={colors?.bg3} fillOnHover={true}
                    onClick={onToggleControls}
                    selected={showControls}
                    title="Canvas Controls"
                />
            </Row>

            {/* undo / redo */}
            <Row style={{background: colors?.bg2, borderRadius: 5, pointerEvents: 'all', overflow: 'hidden'}}
                onPointerDown={(e) => e.stopPropagation()}>
                <Icon value='undo' size='1.2em' style={{padding: 5}} color={canUndo ? colors?.text_dark : colors?.bg3} hvBg={colors?.bg3} fillOnHover={true} onClick={undo} title="Undo" />
                <Icon value='redo' size='1.2em' style={{padding: 5}} color={canRedo ? colors?.text_dark : colors?.bg3} hvBg={colors?.bg3} fillOnHover={true} onClick={redo} title="Redo" />
            </Row>

            {/* zoom to fit */}
            <Row style={{background: colors?.bg2, borderRadius: 5, pointerEvents: 'all', overflow: 'hidden'}}
                onPointerDown={(e) => e.stopPropagation()}>
                <Icon value='recenter' size='1.2em' style={{padding: 5}}
                    hvBg={colors?.bg3} fillOnHover={true}
                    onClick={onZoomToFit}
                    title="Fit all cards in view"
                />
            </Row>

            <GSpacer />

            {/* minimap toggle */}
            <Row style={{background: colors?.bg2, borderRadius: 5, pointerEvents: 'all', overflow: 'hidden'}}
                onPointerDown={(e) => e.stopPropagation()}>
                <Icon value='map' size='1.2em' style={{padding: 5}}
                    hvBg={colors?.bg3} fillOnHover={true}
                    onClick={onToggleMinimap}
                    selected={showMinimap}
                    title="Toggle minimap"
                />
            </Row>
        </Row>
    </Column>;
};