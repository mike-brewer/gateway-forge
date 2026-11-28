import React, { useState, useMemo, useCallback } from 'react'
import { Column, Icon, Row } from '../../common/dom';
import { LayoutManager } from './LayoutManager';
import { ThemeManager } from './ThemeManager';
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { TypesManager } from './TypesManager';
import { capitalize } from '../../utils/helpers';






const Item = ({label, value, colors, onSelect}) => {

    const handleClick = useCallback((e) => {
        if (onSelect) {
            onSelect(e);
        }
    }, [onSelect]);

    return <Row style={{justifyContent: 'space-between', overflow: 'hidden', borderRadius: 5, background: colors?.bg2, margin: '0px 10px', alignItems: 'center', fontSize: '0.9em', flexShrink: 0, border: `1px solid ${colors?.bg3}`}}>
        <div style={{marginLeft: 10, color: colors?.text}}>{label}</div>
        <Icon value='down' flip={true} label={value} style={{padding: 5, borderLeft: `1px solid ${colors?.bg3}`}} iconSize='1.4em' onClick={handleClick} />
    </Row>
};



const ItemLR = ({label, value, colors, onSelect}) => {
    const [hover, setHover] = useState(null);

    const handleClick = useCallback((e) => {
        if (onSelect) {
            onSelect(e);
        }
    }, [onSelect]);

    return <Row style={{justifyContent: 'space-between', overflow: 'hidden', flexShrink: 0, borderRadius: 5, background: colors?.bg2, margin: '0px 10px', alignItems: 'center', fontSize: '0.9em', border: `1px solid ${colors?.bg3}`}}>
        

        <div style={{marginLeft: 10, color: colors?.text}}>{label}</div>

        <Row className='transition' style={{alignItems: 'center', color: colors?.text_dark, borderLeft: `1px solid ${colors?.bg3}`, padding: 5, cursor: 'pointer'}} onClick={handleClick} onMouseEnter={() => setHover('icons')} onMouseLeave={() => setHover(null)}>
            <Icon value='left' iconSize='1.4em' />
            <div style={{color: hover === 'icons' ? colors?.text : colors?.text_dark, marginRight: 5}}>{value}</div>
            <Icon value='right' iconSize='1.4em' />
        </Row>
        
    </Row>
}



function DisplaySidebar({ colors }) {
  const fontFamily = useStateStore((s) => s.state?.ui?.fontFamily);
  const workspaceIconMode = useStateStore((s) => s.state?.ui?.workspaceIconMode);
  const showRecentlyOpened = useStateStore((s) => s.state?.ui?.showRecentlyOpened);
  const updateUI = useStateStore((s) => s.updateUI);


  const onSelectFont = useCallback((e) => {
    openMenu('font-selection-menu', {
        type: 'font-selection',
        anchorRect: e.target.getBoundingClientRect(),
        selectedFontId: fontFamily || 'Rajdhani',
        onSelectFont: (fontId) => {
            updateUI({ fontFamily: fontId });
        }
    });
  }, [fontFamily]);


  const onToggleIconMode = useCallback(() => {
    const newMode = (!workspaceIconMode || workspaceIconMode === 'expanded') ? 'condensed' : 'expanded';
    updateUI({ workspaceIconMode: newMode });
  }, [workspaceIconMode]);

  const onToggleShowRecentlyOpened = useCallback(() => {
    const newValue = !showRecentlyOpened;
    updateUI({ showRecentlyOpened: newValue });
  }, [showRecentlyOpened]);


  return <Column style={{flexGrow: 1, overflow: 'auto', scrollbarWidth: 'thin'}}>
    <LayoutManager colors={colors} />

    <Column style={{gap: 5, margin: '5px 0px 15px 0px'}}>
      <Item label="App Font" value={fontFamily || 'Rajdhani'} colors={colors} onSelect={onSelectFont} />
      <ItemLR label="Workspace Icons" value={capitalize(workspaceIconMode || 'expanded')} colors={colors} onSelect={onToggleIconMode} />
      <ItemLR label="Show Recently Opened" value={capitalize(showRecentlyOpened ? 'true' : 'false')} colors={colors} onSelect={onToggleShowRecentlyOpened} />
    </Column>

    <DisplaySettings colors={colors} />
  </Column>
};



const DisplaySettings = ({ colors }) => {
  const displayTab = useStateStore((s) => s.state?.ui?.displayTab);
  const updateUI = useStateStore((s) => s.updateUI);
  

  return <>
    <Row style={{background: colors?.bg2, borderTop: `2px solid ${colors?.bg}`}}>
      <Icon label='Themes' style={{flexGrow: 1, padding: 5}} hvBg={colors?.bg3} fillOnHover={true} 
        selected={!displayTab || displayTab === 'themes'} onClick={() => updateUI({ displayTab: 'themes' })} />
      <Icon label='Types' style={{flexGrow: 1, padding: 5}} hvBg={colors?.bg3} fillOnHover={true} 
        selected={displayTab === 'types'} onClick={() => updateUI({ displayTab: 'types' })} />
      
    </Row>
    
    {(!displayTab || displayTab === 'themes') && <ThemeManager colors={colors} />}
    {displayTab === 'types' && <TypesManager colors={colors} />}
  </>
};





export default DisplaySidebar