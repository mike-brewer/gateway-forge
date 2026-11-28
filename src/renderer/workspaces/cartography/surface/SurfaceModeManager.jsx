import { useCallback, useMemo } from "react"
import { Icon, Row } from "../../../common/dom"
import { useStateStore } from "../../../stores/useStateStore";


export const SurfaceModeManager = ({ selectedLayer, layoutIndex, colors, controlMode }) => {
    const add_icon = useMemo(() => {
        switch (selectedLayer?.type) {
            case 'procedural':
            case 'image': return null;
            case 'location': return 'add_location';
            case 'region': return 'add_region';
            case 'road': return 'add_path';
            case 'stamp': return 'stamp';
            case 'text': return 'text';
            default: return 'add';
        }
    }, [selectedLayer?.type]);

    const showBrush = selectedLayer?.type === 'procedural';



    const setMode = useCallback((mode) => {
        const updateLayout = useStateStore.getState().updateLayout;
        updateLayout(layoutIndex, { cartographyControlMode: mode });
    }, [layoutIndex]);

    return <Row style={{ position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 5, gap: 5 }}>
        {add_icon && <Row style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden'}}>
            <Icon value={add_icon} size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} fillOnHover={true} selected={controlMode === 'add'} onClick={() => setMode('add')} />
        </Row>}
        {showBrush && <Row style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden'}}>
            <Icon value='brush' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} fillOnHover={true} selected={controlMode === 'brush'} onClick={() => setMode('brush')} />
        </Row>}
        <Row style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden'}}>
            <Icon value='cursor' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} fillOnHover={true} selected={controlMode === 'select'} onClick={() => setMode('select')} />
            <Icon value='pan' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} fillOnHover={true} selected={controlMode === 'pan'} onClick={() => setMode('pan')} />
            <Icon value='measure' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} fillOnHover={true} selected={controlMode === 'measure'} onClick={() => setMode(controlMode === 'measure' ? 'pan' : 'measure')} />
        </Row>
    </Row>
}