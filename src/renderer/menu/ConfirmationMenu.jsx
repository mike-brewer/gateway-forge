import { useCallback } from "react";
import { Column, Icon, Row } from "../common/dom"




export const ConfirmationMenu = ({ menu, colors, onClose}) => {

    const onConfirm = useCallback(() => {
        menu?.onConfirm?.();
        onClose();
    }, [menu, onClose]);

    const onCancel = useCallback(() => {
        menu?.onCancel?.();
        onClose();
    }, [menu, onClose]);
    return <>
        <Row style={{ padding: '8px 12px', alignItems: "center", gap: 8, borderBottom: `1px solid ${colors?.bg3}` }}>
            <Icon value="warning" color={colors?.yellow} size="1.1em" fillOnHover={false} selected={true} />
            <span style={{ fontWeight: 600, fontSize: '0.9em', whiteSpace: "nowrap", color: colors?.text }}>{menu?.label}</span>
        </Row>
        {menu?.message && (
            <Row style={{ padding: '8px 12px', fontSize: '0.85em', color: colors?.text_dark }}>
                {menu.message}
            </Row>
        )}
        <Row style={{ gap: 1, padding: '6px 8px', borderTop: `1px solid ${colors?.bg3}` }}>
            <Icon
                value="close"
                size="0.95em"
                label="Cancel"
                bg={colors?.bg2}
                hvBg={colors?.bg3}
                style={{ padding: '5px 10px', flexGrow: 1, borderRadius: 5, fontSize: '0.85em' }}
                onClick={onCancel}
            />
            <Icon
                value="check"
                size="0.95em"
                label="Confirm"
                bg={colors?.bg2}
                hvBg={colors?.bg3}
                style={{ padding: '5px 10px', flexGrow: 1, borderRadius: 5, fontSize: '0.85em' }}
                color={colors?.green}
                onClick={onConfirm}
            />
        </Row>
    </>;
};