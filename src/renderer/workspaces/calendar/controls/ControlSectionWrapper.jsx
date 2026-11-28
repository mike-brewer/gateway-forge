




import React, { useState } from 'react'
import { Column, GSpacer, Icon, Row } from '../../../common/dom'

function ControlSectionWrapper({ children, colors, icon, label, options, defaultOpen = false, noTransition = false }) {
    const [open, setOpen] = useState(defaultOpen);


    return <Column style={{borderBottom: `2px solid ${colors?.bg}`}}>
        <Row style={{position: 'sticky', top: 0, padding: '5px 10px', alignItems: 'center', background: open ? colors?.bg3 : colors?.bg2, gap: 10, cursor: 'pointer', ...(noTransition ? {} : {transition: 'color 0.2s, background 0.2s'})}} onClick={() => setOpen(o => !o)}>
            <Icon value={icon} size='1.2em' fillOnHover={true} selected={open} />
            <div style={{fontWeight: open ? 'bold' : 'normal', color: open ? colors?.text : colors?.text_dark}}>{label}</div>
        
            <GSpacer />

            {options}
        </Row>

        {open ? children : null}

    </Column>
}

export default ControlSectionWrapper