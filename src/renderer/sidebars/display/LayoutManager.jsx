import { useCallback, useState } from "react";
import { Column, Icon, Row } from "../../common/dom"
import { useStateStore } from "../../stores/useStateStore";

const DEFAULT_ARRAY = Object.freeze([0]);


export const LayoutManager = ({ colors }) => {
    const active = useStateStore((s) => s.state?.activeLayouts || DEFAULT_ARRAY);
    const toggleActive = useCallback((index) => {
        if (index === 0) return;
        let newActive = [...active];
        if (newActive.includes(index)) {
            newActive = newActive.filter(i => i !== index);
        } else {
            newActive.push(index);
        }
        useStateStore.getState().update({ activeLayouts: newActive });
    }, [active]);

    return <Column style={{margin: 10}}>
        <table style={{width: '100%', tableLayout: 'fixed'}}>
            <tbody>
                <tr style={{background: colors?.bg2}}>
                    <td><LayoutItem index={0} active={true} colors={colors}
                        toggleActive={toggleActive} showLock={true} /></td>
                    <td><LayoutItem index={1} active={active.includes(1)} colors={colors} 
                        toggleActive={toggleActive} /></td>
                </tr>
                <tr style={{background: colors?.bg2}}>
                    <td><LayoutItem index={2} active={active.includes(2)} colors={colors} 
                        toggleActive={toggleActive} /></td>
                    <td><LayoutItem index={3} active={active.includes(3)} colors={colors} 
                        toggleActive={toggleActive} /></td>
                </tr>
            </tbody>
        </table>
    </Column>
};



const LayoutItem = ({ colors, index, active, toggleActive, showLock }) => {
    const [hover, setHover] = useState(false);
    
    
    return <Row style={{flexGrow: 1, justifyContent: 'center', alignItems: 'center', height: 40, background: (hover || active) ? colors?.bg3 : colors?.bg, color: (hover || active) ? colors?.text : colors?.text_dark,  transition: 'background 0.2s', cursor: 'pointer'}}
        onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        onClick={() => toggleActive(index)}>
        
        {showLock 
            ? <Icon value='locked' selected={true} fillOnHover={true} />
        : <>{index + 1}</>}
        
    </Row>
};