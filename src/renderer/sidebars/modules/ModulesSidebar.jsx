import React, { useCallback, useMemo, useState } from 'react'
import { Column, GSpacer, Icon, Row } from '../../common/dom'
import { Input, ToggleInput } from '../../common/input'
import { useEntitiesStore } from '../../stores/useEntitiesStore'
import { useThemeStore } from '../../stores/useThemeStore'
import { useMenuStore } from '../../stores/useMenuStore'
import { ExportPanel } from './ExportPanel'
import { ImportPanel } from './ImportPanel'












// ─── Main Sidebar ────────────────────────────────────────────────────

function ModulesSidebar({ colors }) {
  const [tab, setTab] = useState('export');

  const tabStyle = useCallback((active) => ({
    padding: '5px 12px',
    cursor: 'pointer',
    fontWeight: active ? 'bold' : 'normal',
    background: active ? colors?.bg3 : 'transparent',
    color: active ? colors?.text : undefined,
    fontSize: '0.9em',
    flexGrow: 1,
    justifyContent: 'center'
  }), [colors]);

  return <Column style={{ flexGrow: 1, overflow: 'hidden' }}>
        {/* Tab bar */}
        <Row style={{ borderRadius: 5, margin: 10, overflow: 'hidden', border: `1px solid ${colors?.bg3}`, flexShrink: 0 }}>
          <Row className='transition' style={tabStyle(tab === 'export')} onClick={() => setTab('export')}>
            <Icon value='export' size='1.2em' style={{ marginRight: 4 }} />
            Export
          </Row>
          <Row className='transition' style={tabStyle(tab === 'import')} onClick={() => setTab('import')}>
            <Icon value='import' size='1.2em' style={{ marginRight: 4 }} />
            Import
          </Row>
        </Row>

      {tab === 'export' && (
        <ExportPanel colors={colors} />
      )}
      {tab === 'import' && (
        <ImportPanel colors={colors} />
      )}
  </Column>
};







export default ModulesSidebar