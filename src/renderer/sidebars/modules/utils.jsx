




// ─── Toggle Row ──────────────────────────────────────────────────────

import { Row } from "../../common/dom";
import { ToggleInput } from "../../common/input";





export const sectionStyle = { padding: '8px 10px', gap: 6 };
export const labelStyle = { fontSize: '0.85em', opacity: 0.7 };
export const rowCenterStyle = { alignItems: 'center', gap: 6, flexShrink: 0 };
export const chipStyle = (colors) => ({
  padding: '2px 8px',
  borderRadius: 4,
  background: colors?.bg2,
  fontSize: '0.85em',
  cursor: 'pointer',
  alignItems: 'center',
  gap: 4,
  flexShrink: 0,
});



export const ToggleRow = ({ label, value, onToggle, colors, disabled }) => (
  <Row style={{ ...rowCenterStyle, opacity: disabled ? 0.4 : 1, pointerEvents: disabled ? 'none' : 'auto' }}>
    <ToggleInput value={value} onToggle={onToggle} colors={colors} />
    <div style={{ fontSize: '0.85em' }}>{label}</div>
  </Row>
);
