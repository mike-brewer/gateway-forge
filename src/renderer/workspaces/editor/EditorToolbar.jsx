import { useCallback } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import { useMenuStore } from "../../stores/useMenuStore";
import { useLayoutState, useStateStore } from "../../stores/useStateStore";
import { useCreateDocument } from "../../utils/hooks/useCreation";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { ColorInput, Input } from "../../common/input";
import { useHistory } from "../../utils/history";
import { capitalize, ID } from "../../utils/helpers";
import { DateControls } from "../calendar/utils/DateControls";

const STATIC_ARRAY = Object.freeze([]);

const DEFAULT_RELATION_TYPE = 'next';


export const EditorToolbar = ({ layoutIndex, calendar, showDocumentControls, syncMentionNames, toggleSyncMentionNames, doc, colors, editorView, appFont, updateEditor, entityId, formatState, applyFormat, rememberSelection, clearTextColor, insertLink, indentSection, outdentSection, insertMentionFromToolbar, alignSection, activeSectionAlign, compileExportRef, editorType }) => {
    const { undo, redo, canUndo, canRedo } = useHistory();
    const layout = useLayoutState(layoutIndex);
    const updateLayout = useStateStore((s) => s.updateLayout);

    const relationType = layout?.navigationRelationType || DEFAULT_RELATION_TYPE;

    const onCreateDoc = useCreateDocument(entityId, (entId, docId) => {
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('custom-menu');

        if (entId !== entityId) {
            const l = useStateStore.getState().state?.layouts?.[layoutIndex];
            const updateLayout = useStateStore.getState().updateLayout;
            const recent = l?.recentlyOpened ?? STATIC_ARRAY;
            const next = [entId, ...recent.filter((id) => id !== entId)].filter(Boolean);
            updateLayout(layoutIndex, { entityId: entId, recentlyOpened: next });
        }
    });

    const onCloseDoc = useCallback(() => {
        // clear from the layout
        useStateStore.getState().setOpenedDocument(layoutIndex, entityId, null);
    }, [layoutIndex, entityId]);



    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const notify = useNotificationStore.getState().notify;

        const onDelete = () => {
            const deleteDocument = useDocumentsStore.getState().delete;
            if (doc?.id) {
                deleteDocument([doc.id]);
                useStateStore.getState().setOpenedDocument(layoutIndex, entityId, null);
                notify({ type: 'success', message: `Deleted document: ${doc?.title || 'Untitled'}` });
            }
            closeMenu('editor-options-menu');
        };

        const onSaveTemplate = async () => {
            if (!doc) return;
            const createDocument = useDocumentsStore.getState().create;

            try {
                // Deep-clone sections with fresh IDs so the template is independent
                const clonedSections = (doc.sections || []).map(s => ({
                    ...s,
                    id: ID(),
                    // Deep-clone list items if present
                    ...(s.items ? { items: s.items.map(it => ({ ...it, id: `li-${ID()}` })) } : {})
                }));

                await createDocument({
                    id: ID(),
                    title: doc.title || 'Untitled',
                    parent_id: 'template',
                    parent_type: 'template',
                    sections: clonedSections,
                    format: { ...(doc.format || {}) },
                });
                notify({ type: 'success', message: `Saved template: ${doc.title || 'Untitled'}` });
                closeMenu('editor-options-menu');
            } catch (error) {
                notify({ type: 'error', message: 'Failed to save template' });
                closeMenu('editor-options-menu');
            }
        };

        const onOpenTemplates = () => {
            const { bySource, byId } = useDocumentsStore.getState();
            const templateIds = bySource['template'] || [];
            const updateDocument = useDocumentsStore.getState().update;
            closeMenu('editor-options-menu');

            const deleteDocument = useDocumentsStore.getState().delete;

            const collection = templateIds
                .map(id => byId[id])
                .filter(d => d && !d.deleted_at)
                .map(t => ({
                    label: t.title || 'Untitled Template',
                    icon: 'document',
                    icon2: 'right',
                    value: t.id,
                    sections: t.sections,
                    format: t.format,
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
                                        deleteDocument([t.id]);
                                        notify({ type: 'success', message: `Deleted template: ${t.title || 'Untitled'}` });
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
                onSelect: (item) => {
                    if (!doc?.id || !item.sections) return;

                    // Apply template: clone its sections with fresh IDs onto the current doc
                    const clonedSections = (item.sections || []).map(s => ({
                        ...s,
                        id: ID(),
                        ...(s.items ? { items: s.items.map(it => ({ ...it, id: `li-${ID()}` })) } : {})
                    }));

                    updateDocument(doc.id, {
                        sections: clonedSections,
                        format: { ...(item.format || {}) },
                    });
                },
            });
        };

        // ---- Export submenu ----
        const onExport = () => {
            if (!doc?.id) return;
            closeMenu('editor-options-menu');

            // Different export formats based on active editor type
            const exportFormats = editorType === 'markdown' 
                ? [
                    { label: 'Markdown (.md)', icon: 'document', value: 'md' },
                    { label: 'HTML (.html)', icon: 'document', value: 'html' },
                    { label: 'Plain Text (.txt)', icon: 'document', value: 'txt' },
                    { label: 'Word (.docx)', icon: 'document', value: 'docx' },
                ]
                : [
                    { label: 'Gateway Forge (.gwfd)', icon: 'save', value: 'gwfd' },
                    { label: 'HTML (.html)', icon: 'document', value: 'html' },
                    { label: 'Plain Text (.txt)', icon: 'document', value: 'txt' },
                    { label: 'Markdown (.md)', icon: 'document', value: 'md' },
                    { label: 'Word (.docx)', icon: 'document', value: 'docx' },
                ];

            openMenu('export-format-menu', {
                type: 'selection-menu',
                position: { x: e.clientX, y: e.clientY },
                collection: exportFormats,
                onSelect: async (item) => {
                    closeMenu('export-format-menu');

                    try {
                        if (item.value === 'gwfd') {
                            // Check for media and prompt user (only for gatewayforge content)
                            const mediaCheck = await window.api.export.checkMedia(doc.id);
                            if (mediaCheck?.hasMedia) {
                                openMenu('gwfd-media-prompt', {
                                    type: 'confirmation-menu',
                                    position: { x: e.clientX, y: e.clientY },
                                    label: 'Include media?',
                                    message: `This document has ${mediaCheck.mediaCount} media file(s). Include them in the export?`,
                                    onConfirm: async () => {
                                        closeMenu('gwfd-media-prompt');
                                        try {
                                            await window.api.export.exportDocument(doc.id, 'gwfd', { includeMedia: true, contentSource: editorType });
                                            notify({ type: 'success', message: `Exported ${doc?.title || 'document'} as Gateway Forge file with media` });
                                        } catch (error) {
                                            notify({ type: 'error', message: 'Failed to export document with media' });
                                        }
                                    },
                                    onCancel: async () => {
                                        closeMenu('gwfd-media-prompt');
                                        try {
                                            await window.api.export.exportDocument(doc.id, 'gwfd', { includeMedia: false, contentSource: editorType });
                                            notify({ type: 'success', message: `Exported ${doc?.title || 'document'} as Gateway Forge file` });
                                        } catch (error) {
                                            notify({ type: 'error', message: 'Failed to export document' });
                                        }
                                    },
                                });
                            } else {
                                await window.api.export.exportDocument(doc.id, 'gwfd', { includeMedia: false, contentSource: editorType });
                                notify({ type: 'success', message: `Exported ${doc?.title || 'document'} as Gateway Forge file` });
                            }
                        } else {
                            await window.api.export.exportDocument(doc.id, item.value, { contentSource: editorType });
                            const formatName = item.label?.split(' (')[0] || item.value.toUpperCase();
                            notify({ type: 'success', message: `Exported ${doc?.title || 'document'} as ${formatName}` });
                        }
                    } catch (error) {
                        notify({ type: 'error', message: `Failed to export document` });
                    }
                },
            });
        };

        // ---- Import ----
        const onImport = async () => {
            if (!doc?.id) return;
            closeMenu('editor-options-menu');
            try {
                await window.api.export.importDocument(doc.id);
                notify({ type: 'success', message: 'Document imported successfully' });
            } catch (error) {
                notify({ type: 'error', message: 'Failed to import document' });
            }
        };

        openMenu('editor-options-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    { index: 0, label: 'New Document', icon: 'add', action: () => onCreateDoc(layoutIndex) },
                    ]
                },
                { bottomBorder: true, options: [
                    { index: 1, label: 'Save as Template', icon: 'save', action: onSaveTemplate },
                    { index: 2, label: 'Templates', icon: 'right', action: onOpenTemplates }
                    ]
                },
                { bottomBorder: true, options: [
                    { index: 3, label: 'Export', icon: 'export', action: onExport },
                    { index: 4, label: 'Import', icon: 'import', action: onImport },
                    ]
                },
                { bottomBorder: false, options: [
                    { index: 5, label: 'Delete Document', icon: 'delete', color: colors?.red, action: onDelete }
                ]}
            ]
        })
    }, [updateEditor, onCreateDoc, layoutIndex, doc, entityId, colors?.red, editorType]);



    const openAvailableDocuments = useCallback(async (e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const availableDocs = useDocumentsStore.getState().bySource[entityId] || STATIC_ARRAY;

        const docOptions = availableDocs
            .map((dId) => {
                return useDocumentsStore.getState().byId[dId];
            })
            .filter((d) => !d?.deleted_at)
            .map((d) => ({
                label: d.title || 'Untitled',
                icon: 'document',
                action: () => {
                    useStateStore.getState().setOpenedDocument(layoutIndex, entityId, d.id);
                    const closeMenu = useMenuStore.getState().closeGroup;
                    closeMenu('custom-menu');
                },
                selected: d?.id === doc?.id
        }));


        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: false, options: docOptions }
            ]
        })
    }, [updateEditor, entityId, doc?.id, layoutIndex]);


    const updateDocName = useCallback((newName) => {
        if (doc?.id) {
            const updateDocument = useDocumentsStore.getState().update;
            updateDocument(doc.id, { title: newName });
        }
    }, [doc?.id, layoutIndex]);


    const selectFont = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const updateDocument = useDocumentsStore.getState().update;

        openMenu('font-selection', {
            type: 'font-selection',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            onSelectFont: (font) => {
                let newFormat = {
                    ...(doc?.format || {}),
                    fontFamily: font
                }
                updateDocument(doc.id, { format: newFormat });
            },
            onRemove: () => {
                let newFormat = {
                    ...(doc?.format || {}),
                    fontFamily: null
                }
                updateDocument(doc.id, { format: newFormat });
            }
        })
    }, [doc?.format, layoutIndex]);



    const updateFormat = useCallback((patch) => {
        if (doc?.id) {
            const updateDocument = useDocumentsStore.getState().update;
            let newFormat = {
                ...(doc?.format || {}),
                ...patch
            }
            updateDocument(doc.id, { format: newFormat });
        }   
    }, [doc?.id, layoutIndex]);





    const selectEditorView = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const views = [
            { label: 'Write', value: 'write' },
            { label: 'Compile', value: 'compile' },
        ];
        openMenu('editor-view-selection', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: views,
            onSelect: (item) => {
                updateEditor({ view: item.value });
            }
        });
    }, [updateEditor, editorView]);



    const selectEditorType = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const formats = [
            { label: 'Gateway Forge Document (.gwfd)', value: 'gatewayforge' },
            { label: 'Markdown (.md)', value: 'markdown' },
        ];
        openMenu('editor-format-selection', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: formats,
            onSelect: (item) => {
                // update the document itself...
                updateEditor({ type: item.value });

                // ...and if switching to markdown, also update the markdown content with a conversion from the current sections
            }
        });
    }, [updateEditor]);


    const toggleDocumentControls = useCallback(() => {
        updateEditor({ showDocumentControls: !showDocumentControls });
    }, [showDocumentControls, updateEditor]);

    const onSelectTextColor = useCallback((newColor) => {
        if (!newColor) {
            clearTextColor?.();
            return;
        }

        const resolved = newColor?.startsWith?.("#") ? newColor : (colors?.[newColor] || newColor);
        applyFormat?.('foreColor', resolved);
    }, [applyFormat, clearTextColor, colors]);


    // ── Relation type selector (center)
    const selectRelationType = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('nav-relation-type-menu', {
            type: 'relation-type-select-menu',
            anchorRect: e.target.getBoundingClientRect(),
            position: { x: e.clientX, y: e.clientY },
            onSelectType: (type) => {
                updateLayout(layoutIndex, { navigationRelationType: type });
            },
            ensureTypes: ['mention', 'next'],
            selectedRelationType: relationType
        });
    }, [relationType, layoutIndex, updateLayout]);



    return <Column style={{overflow: 'hidden', flexShrink: 0, fontSize: '0.9em', borderBottom: `2px solid ${colors?.bg1}` }}>
        <Row style={{margin: 5, overflow: 'auto hidden', flexShrink: 0, gap: 5,  scrollbarWidth: 'none'}}>
            {doc && <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                <Icon value='close' style={{padding: 5}} size='1.1em' hvBg={colors?.bg3} color={colors?.red}  onClick={onCloseDoc} />

            </Row>}
            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                <Icon value='options' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} onClick={openOptions} />
                                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />

                {doc && <Input value={doc?.title || 'No Document Opened'} style={{margin: 'auto 5px', width: 200}} onBlur={updateDocName} />}
                
                {entityId && <>
                    <Icon value='down' size='1.2em' style={{padding: 5}} onClick={openAvailableDocuments} />    
                    <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                </>}
                <Icon value='down' label={capitalize(editorView || 'write')} style={{padding: 5}} flip={true} hvBg={colors?.bg3} onClick={selectEditorView} />  
            </Row>

            {(!editorView || editorView === 'write') && <>
                <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                    <Icon value='down' label={editorType === 'gatewayforge' ? '.gwfd' : '.md'} style={{padding: 5}} flip={true} hvBg={colors?.bg3} onClick={selectEditorType} />   
                </Row>

                <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                    <Icon value='controls' size='1.2em' style={{padding: 5}} flip={true} hvBg={colors?.bg3} onClick={toggleDocumentControls} 
                        selected={showDocumentControls} fillOnHover={true} />   
                </Row>

                <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                    <Icon value='undo' style={{padding: 5}} size='1.2em' hvBg={colors?.bg3} onClick={undo} color={canUndo ? colors?.text_dark : colors?.bg3} />
                    <Icon value='redo' style={{padding: 5}} size='1.2em' hvBg={colors?.bg3} onClick={redo} color={canRedo ? colors?.text_dark : colors?.bg3} />
                </Row>
            </>}

            
            
            <GSpacer />
            {editorView === 'compile' && <Icon
                value="export"
                label="Compile & Export"
                style={{ padding: '5px 12px', borderRadius: 5, fontWeight: 600, marginLeft: 5, border: `1px solid ${compileExportRef?.current?.includedCount > 0 ? colors?.blue : 'transparent'}` }}
                bg={compileExportRef?.current?.includedCount > 0 ? colors?.bg2 : colors?.bg3}
                hvBg={compileExportRef?.current?.includedCount > 0 ? colors?.blue : colors?.bg3}
                color={compileExportRef?.current?.includedCount > 0 ? colors?.text : colors?.text_dark}
                onClick={compileExportRef?.current?.includedCount > 0 ? (e) => compileExportRef.current.onExport(e) : undefined}
            />}
            {editorView === 'write' && entityId && <DateControls calendar={calendar} entityId={entityId} layoutIndex={layoutIndex} colors={colors} />}
            
        </Row>

        {doc && editorView === 'write' && <Row style={{margin: '0px 5px', gap: 5, overflow: 'auto hidden', flexShrink: 0,  scrollbarWidth: 'none', marginBottom: 5}}>
            {/* ── Relation type selector ── */}
            <Row style={{ borderRadius: 5, overflow: 'hidden', flexShrink: 0, background: `${colors?.yellow}30`}}>
                <Icon value='down' flip={true} label={capitalize(relationType)} hvBg={colors?.bg3} 
                    style={{ padding: '4px 8px' }} onClick={selectRelationType} />
            </Row>

            {/* ── Mention name sync toggle ── */}
            
            
            <Row onMouseDown={(e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); }} style={{fontSize: '0.9em', borderRadius: 5, background: colors?.bg2, overflow: 'hidden'}}>
                <Icon flip={true} label={doc?.format?.fontFamily || appFont} value='down' style={{padding: 5}} hvBg={colors?.bg3} onClick={selectFont} />
                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                <Input type='number' value={doc?.format?.fontSize || 14} style={{border: 'none', background: 'inherit', width: 50, textAlign: 'center'}} onChange={(newFontSize) => updateFormat({ fontSize: newFontSize })} />
                {editorType !== 'markdown' && <>
                    <div onMouseDownCapture={rememberSelection} style={{ margin: 'auto'}}>
                        <ColorInput
                            value={formatState?.foreColor || colors?.text_dark || '#000000'}
                            onSelect={onSelectTextColor}
                            height={20}
                            width={20}
                            style={{ margin: 'auto 4px', borderRadius: 4, border: `1px solid ${colors?.border}` }}
                        />
                    </div>
                    <Icon
                        value='clear'
                        size='1.05em'
                        style={{padding: 5}}
                        hvBg={colors?.bg3}
                        color={formatState?.foreColor ? colors?.text_dark : colors?.bg3}
                        onMouseDown={rememberSelection}
                        onClick={formatState?.foreColor ? () => onSelectTextColor(null) : undefined}
                    />
                    <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                    <Icon value='font_bold' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={formatState?.bold} onClick={() => applyFormat?.('bold')} />
                    <Icon value='font_italic' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={formatState?.italic} onClick={() => applyFormat?.('italic')} />
                    <Icon value='font_underline' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={formatState?.underline} onClick={() => applyFormat?.('underline')} />
                    
                    <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                    <Icon value='align_left' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={!activeSectionAlign || activeSectionAlign === 'left'} onClick={() => alignSection?.('left')} />
                    <Icon value='align_center' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={activeSectionAlign === 'center'} onClick={() => alignSection?.('center')} />
                    <Icon value='align_right' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={activeSectionAlign === 'right'} onClick={() => alignSection?.('right')} />
                    <Icon value='align_justify' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={activeSectionAlign === 'justify'} onClick={() => alignSection?.('justify')} />
                    <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                    <Icon value='format_indent' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} onClick={indentSection} />
                    <Icon value='format_outdent' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} onClick={outdentSection} />
                    <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                    <Icon value='add_link' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} onClick={insertLink} />
                </>}
            </Row>



            <Row
                title={syncMentionNames ? 'Mention sync ON — entity name changes auto-update in this document' : 'Mention sync OFF — click to keep mention names in sync with entities'}
                style={{ fontSize: '0.9em', borderRadius: 5, overflow: 'hidden', flexShrink: 0, background: syncMentionNames ? `${colors?.blue}30` : `${colors?.bg2}` }}>

                <Icon value='mention' size='1.2em' style={{ padding: '5px 5px' }} hvBg={colors?.bg3}
                    selected={syncMentionNames} fillOnHover={true}
                    onClick={toggleSyncMentionNames} />
            </Row>


            
        </Row>}
    </Column>
}