




import React from 'react'
import { Column, Icon, Row } from '../common/dom'
import { SidebarNavigation } from './SidebarNavigation'
import { SidebarPanel } from './SidebarPanel'
import { StaggerRow } from '../common/animate';
import { useStateStore } from '../stores/useStateStore';


const sidebarStyle = {
    height: '100%',
    overflow: 'hidden',
    flexShrink: 0
}


function Sidebar({ colors }) {
  
    const sidebar = useStateStore((s) => s.state?.sidebar);



    return <StaggerRow style={{...sidebarStyle, background: colors?.bg2}}>
        <SidebarNavigation colors={colors} />

        <SidebarPanel colors={colors} />
        {sidebar && <div style={{width: 2, height: '100%', background: colors?.bg}} />}
        {sidebar && <div style={{width: 2, height: '100%', background: colors?.bg3}} />}
        {sidebar && <div style={{width: 2, height: '100%', background: colors?.bg}} />}
    </StaggerRow>
};













export default Sidebar