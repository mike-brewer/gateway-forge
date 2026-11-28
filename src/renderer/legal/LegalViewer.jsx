import React, { useCallback, useEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { useLegalStore } from '../stores/useLegalStore'
import { useStateStore } from '../stores/useStateStore'
import { Row, Column, Icon, GSpacer } from '../common/dom'
import PrivacyPolicyContent from './PrivacyPolicyContent'
import TermsOfServiceContent from './TermsOfServiceContent'
import './legal.css'

const TAB_ITEMS = [
  { id: 'privacy', label: 'Privacy Policy', icon: 'lock' },
  { id: 'terms', label: 'Terms of Service', icon: 'gavel' },
]

export default function LegalViewer({ colors }) {
  const activePage = useLegalStore((s) => s.activePage)
  const close = useLegalStore((s) => s.close)
  const open = useLegalStore((s) => s.open)
  const appFont = useStateStore((s) => s.state?.ui?.fontFamily || 'Rajdhani')

  const onKeyDown = useCallback((e) => {
    if (e.key === 'Escape') close()
  }, [close])

  useEffect(() => {
    if (!activePage) return
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activePage, onKeyDown])

  const root = document.getElementById('menu-root')
  if (!activePage || !root) return null

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: `${colors?.black || '#000'}99`,
      }}
      onMouseDown={close}
    >
      {/* Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: -8 }}
        transition={{ type: 'spring', stiffness: 340, damping: 28 }}
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          width: '90%',
          maxWidth: 720,
          maxHeight: '80vh',
          background: colors?.bg,
          border: `1px solid ${colors?.border}`,
          borderRadius: 5,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: colors?.text_dark,
          fontFamily: appFont,
        }}
      >
        {/* Header */}
        <Row style={{
          padding: '8px 12px',
          alignItems: 'center',
          background: colors?.bg2,
          borderBottom: `1px solid ${colors?.border}`,
          flexShrink: 0,
        }}>
          <Icon value="description" size="1.1em" />
          <span style={{ fontWeight: 600, color: colors?.text, marginLeft: 6, fontSize: '0.95rem' }}>
            {activePage === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
          </span>
          <GSpacer />
          <Icon value="close" hvBg={colors?.bg3} style={{ borderRadius: 3, padding: '2px 4px' }} onClick={close} />
        </Row>

        {/* Tabs */}
        <Row style={{
          padding: '6px 12px',
          gap: 3,
          background: colors?.bg1,
          borderBottom: `1px solid ${colors?.bg3}`,
          flexShrink: 0,
        }}>
          {TAB_ITEMS.map((tab) => {
            const isActive = activePage === tab.id
            return (
              <Row
                key={tab.id}
                className="transition"
                onClick={() => open(tab.id)}
                style={{
                  padding: '4px 12px',
                  borderRadius: 4,
                  cursor: 'pointer',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: '0.85rem',
                  fontWeight: isActive ? 500 : 400,
                  background: isActive ? colors?.bg3 : 'transparent',
                  color: isActive ? colors?.text : colors?.text_dark,
                  border: isActive ? `1px solid ${colors?.border}` : '1px solid transparent',
                }}
              >
                <Icon value={tab.icon} size="0.85em" iconSize="1em"
                  color={isActive ? colors?.text : colors?.text_dark} />
                {tab.label}
              </Row>
            )
          })}
        </Row>

        {/* Scrollable body */}
        <div className="legal-body" style={{
          padding: '16px 20px',
          scrollbarColor: `${colors?.bg3} transparent`,
        }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.15 }}
            >
              {activePage === 'privacy'
                ? <PrivacyPolicyContent colors={colors} />
                : <TermsOfServiceContent colors={colors} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>,
    root
  )
}
