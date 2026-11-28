import { useCallback } from "react";
import { Icon, Row } from "../common/dom";
import { useDocumentsStore } from "../stores/useDocumentsStore";




export const HardDeleteDocumentMenu = ({ menu, colors, onClose }) => {
    const onConfirm = useCallback(() => {
        const hardDelete = useDocumentsStore.getState().hardDelete;

        if (menu.deleteAll) {
            const trashIds = useDocumentsStore.getState().trashIds;
            hardDelete([...trashIds]);
        } else if (menu.document) {
            hardDelete([menu.document.id]);
        }
        onClose();
    }, [menu, onClose]);


    return <>
        <Row style={{ padding: 5, background: colors?.bg2, alignItems: 'center', gap: 10 }}>
            <Icon value='warning' size='1.2em' color={colors?.red} selected={true} fillOnHover={true} hvColor={colors?.red} />
            <div style={{ fontSize: '1.1em', marginRight: 10 }}>This cannot be undone</div>
        </Row>
        <Row style={{ gap: 2, marginTop: 2 }}>
            <Icon value='close' size='1em' label='Cancel' bg={colors?.bg1} hvBg={colors?.bg2} style={{ padding: 5, flexGrow: 1 }}
                onClick={onClose} />
            <Icon value='delete' size='1em' label='Confirm' bg={colors?.bg1} hvBg={colors?.bg2} style={{ padding: 5, flexGrow: 1 }} color={colors?.red}
                onClick={onConfirm} />
        </Row>
    </>;
};
