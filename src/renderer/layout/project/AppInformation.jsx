import React, { useEffect, useState } from 'react'
import { Column, GSpacer, Row } from '../../common/dom'
import { Icon } from '../../common/dom'
import logo from '../../assets/logo512.png';
import { motion } from 'motion/react';
import { StaggerRow, StaggerColumnItem } from '../../common/animate';
import { useLegalStore } from '../../stores/useLegalStore';



function AppInformation({ config, colors }) {
    const [system, setSystem] = useState(null);

    useEffect(() => {
        window.api.config.system().then((res) => {
            setSystem(res);
        }).catch((err) => {
            console.error("Failed to get system info:", err);
        });
    }, []);

    return <Column style={{
        width: 260,
        background: colors?.bg1,
        borderRight: `1px solid ${colors?.bg3}`,
        overflow: 'hidden auto',
        scrollbarWidth: 'thin',
        flexShrink: 0,
    }}>
        {/* App branding */}
        <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '20px 16px 12px' }}
        >
            <img src={logo} alt="GatewayForge" style={{ width: 72, height: 72, marginBottom: 8 }} />
            <div style={{ fontSize: '1.15em', fontWeight: 700, color: colors?.text, letterSpacing: '0.04em' }}>GatewayForge</div>
        </motion.div>

        {/* System info row */}
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
            style={{
                display: 'flex', flexDirection: 'column', gap: 2,
                margin: '0 12px 14px',
                background: colors?.bg2,
                borderRadius: 7,
                border: `1px solid ${colors?.bg3}`,
                overflow: 'hidden',
            }}
        >
            <SystemRow label="Version" value={system?.version || '—'} colors={colors} />
            <SystemRow label="Platform" value={system?.platform || '—'} colors={colors} divider />
            <SystemRow label="Arch" value={system?.arch || '—'} colors={colors} divider />
        </motion.div>

        <GSpacer />

        {/* Legal links */}
        <StaggerRow
            style={{ justifyContent: 'center', gap: 6, padding: '10px 12px 14px', flexWrap: 'wrap', borderTop: `1px solid ${colors?.bg3}` }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}
        >
            <Icon value='lock' label='Privacy' flip={true}
                size='0.75em' style={{ borderRadius: 5, padding: '2px 8px', background: colors?.bg2, fontSize: '0.8em' }}
                hvBg={colors?.bg3} onClick={() => useLegalStore.getState().open('privacy')} />
            <Icon value='gavel' label='Terms' flip={true}
                size='0.75em' style={{ borderRadius: 5, padding: '2px 8px', background: colors?.bg2, fontSize: '0.8em' }}
                hvBg={colors?.bg3} onClick={() => useLegalStore.getState().open('terms')} />
        </StaggerRow>
    </Column>
};


const SystemRow = ({ label, value, colors, divider }) => (
    <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '5px 10px',
        borderTop: divider ? `1px solid ${colors?.bg3}` : 'none',
    }}>
        <span style={{ fontSize: '0.75em', color: colors?.text_dark, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</span>
        <span style={{ fontSize: '0.8em', color: colors?.text, fontWeight: 600 }}>{value}</span>
    </div>
);







export default AppInformation