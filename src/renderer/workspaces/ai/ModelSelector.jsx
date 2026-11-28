import { useMemo } from "react";
import { Icon, Row } from "../../common/dom";

export const ModelSelector = ({ modelId, models = [], onChange, colors }) => {

    const wrapStyle = useMemo(() => ({
        background: colors?.bg2,
        borderRadius: 5,
        overflow: 'hidden',
        flexShrink: 0,
        alignItems: 'center',
    }), [colors?.bg2]);

    const selectStyle = useMemo(() => ({
        background: 'transparent',
        color: colors?.text2,
        border: 'none',
        padding: '4px 6px 4px 4px',
        fontSize: '0.82em',
        cursor: 'pointer',
        outline: 'none',
        maxWidth: 200,
        fontFamily: 'inherit',
    }), [colors?.text2]);

    return (
        <Row style={wrapStyle}>
            <Icon value='ai' iconSize='1.1em' style={{ padding: '4px 0 4px 6px' }} color={colors?.text_dark} />
            <select
                style={selectStyle}
                value={modelId ?? ''}
                onChange={(e) => onChange?.(e.target.value || null)}
            >
                <option value=''>Default model</option>
                {models.map((m) => (
                    <option key={m.id} value={m.id}>{m.name ?? m.id}</option>
                ))}
            </select>
        </Row>
    );
};
