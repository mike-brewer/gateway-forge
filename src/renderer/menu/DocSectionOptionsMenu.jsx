import { useCallback } from "react";
import { MenuOption, MenuSection } from "./MenuComponents";
import { useMenuStore } from "../stores/useMenuStore";
import { useSectionClipboard } from "../stores/useSectionClipboard";
import { useNotificationStore } from "../stores/useNotificationStore";
import { Icon, Row } from "../common/dom";





export const DocSectionOptionsMenu = ({ menu, onClose, colors }) => {
    const clipboardSections = useSectionClipboard(s => s.sections);
    const setSections = useSectionClipboard(s => s.setSections);

    const onCopy = useCallback(() => {
        const toCopy = menu?.selectedSections?.length > 0
            ? menu.selectedSections
            : [menu?.section];
        const filtered = toCopy.filter(Boolean);
        setSections(filtered);
        useNotificationStore.getState().notify({
            message: filtered.length === 1 ? '1 section copied' : `${filtered.length} sections copied`,
            type: 'info',
        });
        onClose();
    }, [menu?.selectedSections, menu?.section, setSections, onClose]);

    const onPaste = useCallback(() => {
        if (!clipboardSections?.length) return;
        let afterId = menu?.section?.id;
        for (const sec of clipboardSections) {
            const { id: _id, ...rest } = sec;
            const newId = menu?.insertSection?.(sec.type, afterId, rest);
            // insertSection may not return the new id, so we generate one consistently
            // by relying on the store's push order; chain by using a stable newly-created id
            afterId = newId ?? afterId;
        }
        useNotificationStore.getState().notify({
            message: clipboardSections.length === 1 ? '1 section pasted' : `${clipboardSections.length} sections pasted`,
            type: 'success',
        });
        onClose();
    }, [clipboardSections, menu?.section?.id, menu?.insertSection, onClose]);

    const onDelete = useCallback(() => {
        if (menu?.selectedSectionIds) {
            for (const id of menu.selectedSectionIds) {
                menu?.deleteSection?.(id);
            }
        } else {
            menu?.deleteSection?.(menu?.section?.id);
        }
        onClose();
    }, [menu?.deleteSection, menu?.section?.id, menu?.selectedSectionIds, onClose]);


    const openAddSectionsSubMenu = useCallback((e) => {
        e.stopPropagation();
        onClose();

        const handleInsert = (type) => {
            menu?.insertSection?.(type, menu?.section?.id);
            const closeMenu = useMenuStore.getState().closeGroup;
            closeMenu('custom-menu');
        };

        const openMenu = useMenuStore.getState().openRoot;
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: menu.position.x,
                y: menu.position.y,
            },
            anchorRect: menu.anchorRect,
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Header', icon: 'header', action: () => handleInsert('header') },
                    { label: 'Paragraph', icon: 'paragraph', action: () => handleInsert('paragraph') },
                    { label: 'List', icon: 'list', action: () => handleInsert('list') },
                    { label: 'Table', icon: 'table', action: () => handleInsert('table') },
                ]},
                { bottomBorder: true, options: [
                    { label: 'Image', icon: 'image', action: () => handleInsert('image') },
                    { label: 'YouTube', icon: 'video', action: () => handleInsert('video') },
                    { label: 'Audio', icon: 'audio', action: () => handleInsert('audio') },
                    { label: 'Web Embed', icon: 'web_embed', action: () => handleInsert('web_embed') },
                ]},
                { options: [
                    { label: 'Divider', icon: 'divider', action: () => handleInsert('divider') },
                ]}
            ]
        });
    }, [menu.position.x, menu.position.y, menu.anchorRect, menu.insertSection, menu.section?.id, onClose]);



    const changeHeaderLevel = useCallback((level) => {
        menu?.updateSection?.(menu?.section?.id, { level });
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('doc-section-options-menu');
    }, [menu?.updateSection, menu?.section?.id]);

    const toggleViewAsGraph = useCallback(() => {
        menu?.updateSection?.(menu?.section?.id, { viewAsGraph: !menu?.section?.viewAsGraph });
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('doc-section-options-menu');
    }, [menu?.updateSection, menu?.section?.id, menu?.section?.viewAsGraph]);

    const toggleHideOptions = useCallback(() => {
        menu?.updateSection?.(menu?.section?.id, { hideOptions: !menu?.section?.hideOptions });
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('doc-section-options-menu');
    }, [menu?.updateSection, menu?.section?.id, menu?.section?.hideOptions]);


    const openSectionStyleMenu = useCallback((e) => {
        e?.stopPropagation?.();
        onClose();
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('section-style-menu', {
            type: 'section-style-menu',
            position: { x: menu.position.x, y: menu.position.y },
            anchorRect: menu.anchorRect,
            section: menu.section,
            documentId: menu.documentId,
            updateSection: menu.updateSection,
        });
    }, [menu?.position?.x, menu?.position?.y, menu?.anchorRect, menu?.section, menu?.updateSection, onClose]);


    return <>
        {menu?.section?.type === 'header' && <Row style={{borderBottom: `1px solid ${colors?.border}`}}>
            <Icon label='1' size='1em' style={{flexGrow: 1, padding: '3px 0px'}} hvBg={colors?.bg3} labelMarginLeft={0} selected={!menu?.section?.level || menu?.section?.level === 1} 
                onClick={() => changeHeaderLevel(1)} />
            <Icon label='2' size='1em' style={{flexGrow: 1, padding: '3px 0px'}} hvBg={colors?.bg3} labelMarginLeft={0} selected={menu?.section?.level === 2} 
                onClick={() => changeHeaderLevel(2)} />
            <Icon label='3' size='1em' style={{flexGrow: 1, padding: '3px 0px'}} hvBg={colors?.bg3} labelMarginLeft={0} selected={menu?.section?.level === 3} 
                onClick={() => changeHeaderLevel(3)} />
            <Icon label='4' size='1em' style={{flexGrow: 1, padding: '3px 0px'}} hvBg={colors?.bg3} labelMarginLeft={0} selected={menu?.section?.level === 4} 
                onClick={() => changeHeaderLevel(4)} />
            <Icon label='5' size='1em' style={{flexGrow: 1, padding: '3px 0px'}} hvBg={colors?.bg3} labelMarginLeft={0} selected={menu?.section?.level === 5} 
                onClick={() => changeHeaderLevel(5)} />
            <Icon label='6' size='1em' style={{flexGrow: 1, padding: '3px 0px'}} hvBg={colors?.bg3} labelMarginLeft={0} selected={menu?.section?.level === 6} 
                onClick={() => changeHeaderLevel(6)} />
        </Row>}
        {menu?.section?.type === 'table' && <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='As Graph' icon='box' colors={colors} selected={menu?.section?.viewAsGraph} action={toggleViewAsGraph} />
        </MenuSection>}
        {['image', 'video'].includes(menu?.section?.type) && <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Hide Options' icon='box' selected={menu?.section?.hideOptions} colors={colors} action={toggleHideOptions} />
        </MenuSection>}
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Section Style' icon='right' colors={colors} action={openSectionStyleMenu} />
        </MenuSection>
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Add Section' icon='right' colors={colors} action={openAddSectionsSubMenu} />
        </MenuSection>
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption
                label={menu?.selectedSections?.length > 0 ? `Copy ${menu.selectedSections.length} Sections` : 'Copy Section'}
                icon='copy'
                colors={colors}
                action={onCopy}
            />
            {clipboardSections?.length > 0 && (
                <MenuOption
                    label={clipboardSections.length === 1 ? 'Paste Section' : `Paste ${clipboardSections.length} Sections`}
                    icon='paste'
                    colors={colors}
                    action={onPaste}
                />
            )}
        </MenuSection>
        <MenuSection bottomBorder={false} colors={colors}>
            <MenuOption label={menu?.selectedSectionIds ? `Delete ${menu.selectedSectionIds.size} Sections` : 'Delete Section'} icon='delete' colors={colors} color={colors?.red} action={onDelete} />
        </MenuSection>
    
    </>
};