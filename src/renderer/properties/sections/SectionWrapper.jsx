import { useCallback, useState } from "react"
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import { useMenuStore } from "../../stores/useMenuStore";
import { useStateStore } from "../../stores/useStateStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { Input } from "../../common/input";
import { ID } from "../../utils/helpers";





export const SectionWrapper = ({ section, colors, deleteSection, updateSection, children, options, onReorder }) => {
    const [open, setOpen] = useState(true);
    const [draggingOver, setDraggingOver] = useState(false);
    const notify = useNotificationStore((s) => s.notify);


    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();


        const onDelete = () => {
            deleteSection(section?.id);
            notify({ type: 'success', message: `Deleted section: ${section?.name || 'Untitled'}` });
            closeMenu('custom-menu');
        };


        const onSaveTemplate = () => {
            const updateState = useStateStore.getState().update;
            const currentTemplates = useStateStore.getState().state?.sectionTemplates || [];

            // Deep-clone items with fresh IDs so the template is independent
            const clonedData = { ...section };
            delete clonedData.id;

            if (clonedData.items) {
                if (Array.isArray(clonedData.items)) {
                    clonedData.items = clonedData.items.map(it => ({ ...it, id: `item-${ID()}` }));
                } else if (typeof clonedData.items === 'object') {
                    clonedData.items = { ...clonedData.items };
                }
            }

            const template = {
                id: `stpl-${ID()}`,
                name: section?.name || 'Untitled Section',
                type: section?.type,
                data: clonedData,
            };

            updateState({ sectionTemplates: [...currentTemplates, template] });
            notify({ type: 'success', message: `Saved section template: ${template.name}` });
            closeMenu('custom-menu');
        };


        const onOpenTemplates = () => {
            const currentTemplates = (useStateStore.getState().state?.sectionTemplates || [])
                .filter(t => t.type === section?.type);
            closeMenu('custom-menu');

            const collection = currentTemplates.map(t => ({
                label: t.name || 'Untitled Template',
                icon: t.type || 'entity',
                icon2: 'right',
                value: t.id,
                templateData: t,
                action2: (e2) => {
                    openMenu('template-options-menu', {
                        type: 'custom-menu',
                        position: {
                            x: e2.clientX,
                            y: e2.clientY,
                        },
                        sections: [
                            { bottomBorder: false, options: [
                                { label: 'Delete Template', icon: 'delete', color: colors?.red, action: () => {
                                    const updateState = useStateStore.getState().update;
                                    const latest = useStateStore.getState().state?.sectionTemplates || [];
                                    updateState({ sectionTemplates: latest.filter(tp => tp.id !== t.id) });
                                    notify({ type: 'success', message: `Deleted template: ${t.name || 'Untitled'}` });
                                    closeMenu('template-options-menu');
                                    closeMenu('custom-menu-sub');
                                    onOpenTemplates();
                                }}
                            ]}
                        ]
                    });
                },
            }));

            if (collection.length === 0) {
                collection.push({ label: 'No templates saved', icon: 'info' });
            }

            openMenu('custom-menu-sub', {
                type: 'selection-menu',
                position: {
                    x: e.clientX,
                    y: e.clientY,
                },
                collection,
                onSelect: (selected) => {
                    if (!section || !selected.templateData) return;
                    const tpl = selected.templateData;

                    // Clone items with fresh IDs
                    const clonedData = { ...tpl.data };
                    if (clonedData.items) {
                        if (Array.isArray(clonedData.items)) {
                            clonedData.items = clonedData.items.map(it => ({ ...it, id: `item-${ID()}` }));
                        } else if (typeof clonedData.items === 'object') {
                            clonedData.items = { ...clonedData.items };
                        }
                    }

                    // Apply template data to the current section (keep the section's id)
                    const { id, ...rest } = clonedData;
                    updateSection(section?.id, { ...rest, name: tpl.name || section?.name });
                    notify({ type: 'success', message: `Applied template: ${tpl.name || 'Untitled'}` });
                },
            });
        };


        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Save as Template', icon: 'save', action: onSaveTemplate },
                    { label: 'Templates', icon: 'right', action: onOpenTemplates },
                ]},
                { bottomBorder: false, options: [
                    { label: 'Delete Section', icon: 'delete', action: onDelete, color: colors?.red }
                ]}
            ]
        });
    }, [deleteSection, updateSection, section, colors, notify]);





    const onDragStart = useCallback((e) => {
        e.stopPropagation();
        e.dataTransfer.setData('application/property-section-id', section?.id);
        e.dataTransfer.effectAllowed = 'move';
    }, [section?.id]);

    const onDragOver = useCallback((e) => {
        if (!e.dataTransfer.types?.includes('application/property-section-id')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDraggingOver(true);
    }, []);

    const onDragLeave = useCallback(() => {
        setDraggingOver(false);
    }, []);

    const onDrop = useCallback((e) => {
        if (!e.dataTransfer.types?.includes('application/property-section-id')) return;
        e.preventDefault();
        e.stopPropagation();
        setDraggingOver(false);

        const sourceSectionId = e.dataTransfer.getData('application/property-section-id');
        if (!sourceSectionId || sourceSectionId === section?.id) return;
        onReorder?.(sourceSectionId, section?.id);
    }, [section?.id, onReorder]);


    return <Column style={{borderBottom: `2px solid ${colors?.bg}`, overflow: 'hidden', flexShrink: 0}}>
        <Row
            style={{
                alignItems: 'center',
                background: open ? colors?.bg3 : colors?.bg2,
                padding: '0px 5px',
                transition: 'color 0.2s, background 0.2s',
                overflow: 'hidden',
                ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : null),
            }}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}>
            <Icon draggable={true} onDragStart={onDragStart} value={section?.type} size='1.1em' fillOnHover={true} selected={open} style={{padding: 3, cursor: 'grab'}} title='Drag to Reorder Section' valueOnHover='move' />
            <Input value={section?.name || ''} onBlur={(newName) => updateSection(section?.id, { name: newName })} colors={colors} 
                style={{border: 'none', background: 'inherit', flexGrow: 1, fontWeight: open ? 'bold' : 'normal', color: open ? colors?.text : colors?.text_dark, minWidth: 0}}  />
            
            <GSpacer />

            <Row>  
                {options}
                <Icon value='options' size='1.1em' fillOnHover={true} hvColor={colors?.text} onClick={openOptions} />
                <Icon value={open ? 'up' : 'down'} size='1.1em' selected={open} onClick={() => setOpen(o => !o)} fillOnHover={true} hvColor={colors?.text} />
            </Row>
        </Row>
    
        {open ? children : null}
    </Column>
}