import { useCallback } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useMenuStore } from "../../stores/useMenuStore";
import { Input } from "../../common/input";

export const AIToolbar = ({ activeConversation, conversations = [], onSelectConversation, onCreateConversation, onDeleteConversation, onRenameConversation, onClose, colors }) => {

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const options = [
            { label: 'New Conversation', icon: 'add', action: () => { closeMenu('ai-options-menu'); onCreateConversation?.(); } },
        ];
        if (activeConversation) {
            options.push({ label: 'Delete Conversation', icon: 'delete', color: colors?.red, action: () => { closeMenu('ai-options-menu'); onDeleteConversation?.(activeConversation.id); } });
        }
        openMenu('ai-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ bottomBorder: false, options }],
        });
    }, [activeConversation, onCreateConversation, onDeleteConversation, colors?.red]);

    const openConversationPicker = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const options = conversations.map((c) => ({
            label: c.title || 'Untitled Conversation',
            icon: 'ai',
            selected: c.id === activeConversation?.id,
            action: () => { closeMenu('custom-menu'); onSelectConversation?.(c.id); },
        }));
        if (options.length === 0) options.push({ label: 'No conversations yet', icon: 'info' });
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ bottomBorder: false, options }],
        });
    }, [conversations, activeConversation?.id, onSelectConversation]);

    const divider = <div style={{ height: '100%', borderRight: `2px solid ${colors?.bg}` }} />;

    return (
        <Column style={{ overflow: 'hidden', flexShrink: 0, fontSize: '0.9em', borderBottom: `2px solid ${colors?.bg1}` }}>
            <Row style={{ margin: 5, overflow: 'auto hidden', flexShrink: 0, gap: 5, scrollbarWidth: 'none' }}>

                {activeConversation && (
                    <Row style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0 }}>
                        <Icon value='close' style={{ padding: 5 }} size='1.1em' hvBg={colors?.bg3} color={colors?.red} onClick={onClose} />
                    </Row>
                )}

                <Row style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0 }}>
                    <Icon value='options' size='1.2em' style={{ padding: 5 }} hvBg={colors?.bg3} onClick={openOptions} />
                    {divider}

                    {activeConversation ? (
                        <Input
                            value={activeConversation.title || 'Untitled Conversation'}
                            style={{ margin: 'auto 5px', width: 200 }}
                            onBlur={(newTitle) => onRenameConversation?.(activeConversation.id, newTitle)}
                        />
                    ) : <></>}

                    <Icon
                        value='down'
                        size='1.2em'
                        style={{ padding: 5 }}
                        hvBg={colors?.bg3}
                        onClick={openConversationPicker}
                    />
                </Row>

                <GSpacer />

                <Row style={{ background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0 }}>
                    <Icon
                        value='add'
                        size='1.2em'
                        style={{ padding: 5 }}
                        hvBg={colors?.bg3}
                        title='New Conversation'
                        onClick={onCreateConversation}
                    />
                </Row>

            </Row>
        </Column>
    );
};
