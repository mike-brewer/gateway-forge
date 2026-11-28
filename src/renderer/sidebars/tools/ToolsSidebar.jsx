import React, { useCallback } from 'react'
import { Column, GSpacer, Icon, Row } from '../../common/dom'
import { useStateStore } from '../../stores/useStateStore'
import { DiceRoller } from './DiceRoller'
import { AudioTool } from './AudioTool';
import { StaggerColumn } from '../../common/animate';




function CollapsibleToolSection({ index, id, icon, title, colors, children, options }) {
  const isOpen = useStateStore((s) => s.state?.ui?.[`tool_${id}_open`] !== false);
  const updateUI = useStateStore((s) => s.updateUI);

  const toggle = useCallback(() => {
    updateUI({ [`tool_${id}_open`]: !isOpen });
  }, [id, isOpen, updateUI]);

  return <StaggerColumn style={{ borderBottom: `2px solid ${colors?.bg}` }}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: index * 0.1 }}
    >
    <Row
      style={{
        padding: '2px 5px',
        alignItems: 'center',
        gap: 5,
        background: isOpen ? colors?.bg3 : colors?.bg2,
        cursor: 'pointer',
        userSelect: 'none',
      }}
      onClick={toggle}>
      <Icon value={icon} selected={isOpen} fillOnHover size="1.2em" />
      <b style={{ color: isOpen ? colors?.text : colors?.text_dark, fontWeight: isOpen ? 'bold' : 'normal' }}>{title}</b>
      <GSpacer />
      <Row onClick={(e) => e.stopPropagation()}>{options}</Row>
      <Icon value={isOpen ? 'up' : 'down'} size="1.1em" selected={isOpen} fillOnHover hvColor={colors?.text} />
    </Row>
    {isOpen && children}
  </StaggerColumn>
}


function ToolsSidebar({ colors }) {








  return <Column style={{ overflowY: 'auto', flexGrow: 1, borderTop: `2px solid ${colors?.bg}` }}>
    <CollapsibleToolSection index={1} id="audio" icon="audio" title="Audio Player" colors={colors}>
      <AudioTool colors={colors} />
    </CollapsibleToolSection>

    <CollapsibleToolSection index={2} id="dice" icon="dice" title="Dice Roller" colors={colors}>
      <DiceRoller colors={colors} />
    </CollapsibleToolSection>
  
  </Column>
}


export default ToolsSidebar