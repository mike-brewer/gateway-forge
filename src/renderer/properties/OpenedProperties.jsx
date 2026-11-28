import React, { useCallback, useEffect, useMemo } from 'react'
import { Column, GSpacer, Icon, Row } from '../common/dom'
import { useEntitiesStore } from '../stores/useEntitiesStore'
import { ColorInput, Input } from '../common/input';
import { useMenuStore } from '../stores/useMenuStore';
import { useRelationsStore } from '../stores/useRelationsStore';
import { useDocumentsStore } from '../stores/useDocumentsStore';

import { capitalize, ID } from '../utils/helpers';
import { useGetEntityColor, useGetRelationColor } from '../utils/hooks/useColorManagement';
import { useStateStore } from '../stores/useStateStore';
import { ProfileImage } from './ProfileImage';
import { Description } from './Description';
import { useTypesStore } from '../stores/useTypesStore';
import { useDeletePropertySection, useInsertPropertySection, useSelectSubtype, useSelectType, useUpdatePropertySection, useUpdateSubtype, useUpdateType } from './utils/hooks';
import { DatasetSection } from './sections/DatasetSection';
import { AudioSection } from './sections/AudioSection';
import { InventorySection } from './sections/InventorySection';
import { GallerySection } from './sections/GallerySection';
import { TagsSection } from './sections/TagsSection';
import { TasksSection } from './sections/TasksSection';
import { SequenceSection } from './sections/SequenceSection';
import { SnippetSection } from './sections/SnippetSection';



const STATIC_ARRAY = Object.freeze([]);

function OpenedProperties({ openedId, colors }) {
    
    const entity = useEntitiesStore((s) => s.byId[openedId]);
    const relation = useRelationsStore((s) => s.byId[openedId]);
    const doc = useDocumentsStore((s) => s.byId[openedId]);
    const entitiesLoaded = useEntitiesStore((s) => s.isLoaded);
    const relationsLoaded = useRelationsStore((s) => s.isLoaded);
    const documentsLoaded = useDocumentsStore((s) => s.isLoaded);

    const item = entity || relation || doc;

    const type = entity ? 'entity' : relation ? 'relation' : doc ? 'document' : null;

    const updateType = useUpdateType(type, entity, relation, doc);
    const updateSubType = useUpdateSubtype(type, entity, relation, doc);
    const selectType = useSelectType(type, entity, relation, doc);
    const selectSubType = useSelectSubtype(type, entity, relation, doc);




    const sections = useMemo(() => {
        return (item?.data?.sections || []);
    }, [item?.data?.sections]);


    const insertSection = useInsertPropertySection(type, entity, relation, doc);
    const updateSection = useUpdatePropertySection(type, entity, relation, doc);
    const deleteSection = useDeletePropertySection(type, entity, relation, doc);

    const reorderSection = useCallback((sourceSectionId, targetSectionId) => {
        if (!sourceSectionId || !targetSectionId || sourceSectionId === targetSectionId) return;

        const allSections = [...(item?.data?.sections || [])];
        const sourceIndex = allSections.findIndex(s => s?.id === sourceSectionId);
        const targetIndex = allSections.findIndex(s => s?.id === targetSectionId);
        if (sourceIndex === -1 || targetIndex === -1) return;

        const [moved] = allSections.splice(sourceIndex, 1);
        allSections.splice(targetIndex, 0, moved);

        if (type === 'entity' && entity) {
            useEntitiesStore.getState().update(entity.id, {
                data: {
                    ...(entity.data || {}),
                    sections: allSections
                }
            });
        } else if (type === 'relation' && relation) {
            useRelationsStore.getState().update(relation.id, {
                data: {
                    ...(relation.data || {}),
                    sections: allSections
                }
            });
        } else if (type === 'document' && doc) {
            useDocumentsStore.getState().update(doc.id, {
                data: {
                    ...(doc.data || {}),
                    sections: allSections
                }
            });
        }
    }, [item?.data?.sections, type, entity, relation, doc]);



    useEffect(() => {
        if (!openedId) return;
        if (item) return; // still found in one of the stores — nothing to clear

        // Clear openedId as soon as the store that *would* contain this type of
        // item reports it is fully loaded but the item is absent.  We don't need
        // ALL three stores to be ready — just the one(s) that loaded first and
        // definitively don't contain the ID.  This prevents stale items from
        // lingering in the panel during the load window when only some stores
        // have finished hydrating.
        const storeIsLoaded = entitiesLoaded || relationsLoaded || documentsLoaded;
        if (storeIsLoaded) {
            const updateState = useStateStore.getState().update;
            updateState({ openedId: null });
        }
    }, [openedId, item, entitiesLoaded, relationsLoaded, documentsLoaded]);


    

    return <Column style={{width: 300, background: colors?.bg1, flexShrink: 0}}>
        {entity && <EntityHeader entity={entity} colors={colors} />}
        {relation && <RelationHeader relation={relation} colors={colors} />}
        {doc && <DocumentHeader doc={doc} colors={colors} />}
    
        {type !== 'document' && <Row style={{borderBottom: `2px solid ${colors?.bg}`}}>
            <Row style={{flexGrow: 1, borderRight: `2px solid ${colors?.bg}`, padding: 5, justifyContent: 'space-between', alignItems: 'center'}}>
                <Input value={capitalize(item?.type)} placeholder='Type' style={{width: 50, flexGrow: 1, background: 'inherit', border: 'none'}} 
                    onBlur={updateType} />
                <Icon value='down' onClick={selectType} />
            </Row>
            <Row style={{flexGrow: 1, padding: 5, justifyContent: 'space-between', alignItems: 'center'}}>
                <Input value={capitalize(item?.subtype)} placeholder='Sub-Type' style={{width: 50, flexGrow: 1, background: 'inherit', border: 'none'}} 
                    onBlur={updateSubType}/>
                <Icon value='down' onClick={selectSubType} />
            </Row>
        </Row>}

        {relation && 
            <RelationEndpoints relation={relation} colors={colors} />
        }

        {doc && 
            <DocumentParent doc={doc} colors={colors} />
        }
        

        <Column style={{overflow: 'hidden auto', scrollbarWidth: 'thin', flexGrow: 1}}>
            {item?.data?.showProfileImage !== false && 
                <ProfileImage type={type} entity={entity} relation={relation} doc={doc} colors={colors} />
            }
            {item?.data?.showTags && 
                <TagsSection type={type} entity={entity} relation={relation} doc={doc} colors={colors} />
            }
            
            <Description type={type} entity={entity} relation={relation} doc={doc} colors={colors} />
    
            {sections?.map((section, index) => {

                switch (section.type) {
                    case 'snippet': 
                        return <SnippetSection
                            key={section?.id || ('prop-section-' + index)}
                            section={section} 
                            colors={colors} 
                            deleteSection={deleteSection} 
                            updateSection={updateSection} 
                            onReorder={reorderSection}
                            entityId={entity?.id || relation?.id || doc?.id}
                        />
                    case 'inventory':  
                        return <InventorySection 
                            key={section?.id || ('prop-section-' + index)}
                            section={section} 
                            colors={colors} 
                            deleteSection={deleteSection} 
                            updateSection={updateSection} 
                            onReorder={reorderSection}
                        />;
                    case 'dataset':
                        return <DatasetSection
                            key={section?.id || ('prop-section-' + index)}
                            section={section} 
                            colors={colors} 
                            deleteSection={deleteSection} 
                            updateSection={updateSection} 
                            onReorder={reorderSection}
                        />;
                    case 'audio':
                        return <AudioSection
                            key={section?.id || ('prop-section-' + index)}
                            section={section} 
                            colors={colors} 
                            deleteSection={deleteSection} 
                            updateSection={updateSection} 
                            onReorder={reorderSection}
                        />;
                    case 'gallery': 
                        return <GallerySection
                            key={section?.id || ('prop-section-' + index)}
                            section={section} 
                            colors={colors} 
                            deleteSection={deleteSection} 
                            updateSection={updateSection}
                            onReorder={reorderSection}
                        />;
                    case 'tasks':
                        return <TasksSection
                            key={section?.id || ('prop-section-' + index)}
                            section={section}
                            colors={colors}
                            deleteSection={deleteSection}
                            updateSection={updateSection}
                            onReorder={reorderSection}
                        />;
                    case 'sequence': 
                        return <SequenceSection
                            key={section?.id || ('prop-section-' + index)}
                            section={section}
                            colors={colors}
                            deleteSection={deleteSection}
                            updateSection={updateSection}
                            onReorder={reorderSection}
                            entityId={openedId}
                        />;
                    default: return null;
                }
            })}

                <SectionsBar type={type} entity={entity} relation={relation} doc={doc} colors={colors} openedId={openedId} 
                    insertSection={insertSection} /> 

            <GSpacer />

        </Column>


    
        
        <ControlBar type={type} entity={entity} relation={relation} doc={doc} colors={colors} openedId={openedId} />
    </Column>
};




const EntityHeader = ({ entity, colors }) => {
    const getEntityColor = useGetEntityColor(colors);

    const updateName = useCallback((newName) => {
        const updateEntities = useEntitiesStore.getState().update;
        updateEntities(entity.id, { name: newName });
    }, [entity.id, entity?.name]);


    const updateColor = useCallback((value) => {
        const updateEntities = useEntitiesStore.getState().update;
        updateEntities(entity.id, {
            data: {
                ...(entity.data || {}),
                color: value
            }
        });
    }, [entity.id, entity?.data]);


    const color = useMemo(() => {
        return getEntityColor(entity);
    }, [entity?.data?.color, entity?.name, colors?.text_dark]);

    const onDragStart = useCallback((e) => {
        e.dataTransfer.setData("text/plain", `entity:${entity.id}`);
        e.dataTransfer.effectAllowed = "copyMove";
    }, [entity.id]);

    return <Row style={{fontSize: '1.5em', padding: 5, gap: 5, background: colors?.bg2, borderBottom: `2px solid ${colors?.bg}`, alignItems: 'center'}}>
        <Icon draggable={true} data-entity-id={entity.id} onDragStart={onDragStart} value={entity?.subtype} value2={entity?.type || 'entity'} fillOnHover={true} selected={true} hvColor={getEntityColor(entity)} />
        <Input value={entity?.name || ''} style={{border: 'none', background: 'inherit', flexGrow: 1, minWidth: 0}} onBlur={updateName} blurOnEnter={true} />
        <ColorInput value={color || ''} onBlur={updateColor} onSelect={updateColor} style={{borderRadius: 5, border: `1px solid ${colors?.bg3}`}} />
    </Row>
}



const RelationHeader = ({ relation, colors }) => {
    const getRelationColor = useGetRelationColor(colors);

    const updateName = useCallback((newName) => {
        const updateRelation = useRelationsStore.getState().update;
        updateRelation(relation.id, {
            data: {
                ...(relation.data || {}),
                name: newName
            }
        });
    }, [relation.id, relation.data]);

    return <Row style={{fontSize: '1.5em', padding: 5, gap: 5, background: colors?.bg2, borderBottom: `2px solid ${colors?.bg}`}}>
        <Icon value='relation' fillOnHover={true} selected={true} hvColor={getRelationColor(relation)} />
        <Input value={relation?.data?.name || ''} style={{border: 'none', background: 'inherit', flexGrow: 1}} 
            placeholder='Relation Name' onBlur={updateName} blurOnEnter={true} />
    </Row>
};



const DocumentHeader = ({ doc, colors }) => {

    const updateTitle = useCallback((newTitle) => {
        const updateDocument = useDocumentsStore.getState().update;
        updateDocument(doc.id, { title: newTitle });
    }, [doc.id]);

    const updateColor = useCallback((value) => {
        const updateDocument = useDocumentsStore.getState().update;
        updateDocument(doc.id, {
            data: {
                ...(doc.data || {}),
                color: value
            }
        });
    }, [doc.id, doc.data]);

    const color = useMemo(() => {
        return doc?.data?.color || colors?.text_dark;
    }, [doc?.data?.color, colors?.text_dark]);


    return <Row style={{fontSize: '1.5em', padding: 5, gap: 5, background: colors?.bg2, borderBottom: `2px solid ${colors?.bg}`, alignItems: 'center'}}>
        <Icon value='document' fillOnHover={true} selected={true} hvColor={color} color={color} />
        <Input value={doc?.title || ''} style={{border: 'none', background: 'inherit', flexGrow: 1, minWidth: 0, color: colors?.orange}} onBlur={updateTitle} blurOnEnter={true} />
        <ColorInput value={color || ''} onBlur={updateColor} onSelect={updateColor} style={{borderRadius: 5, border: `1px solid ${colors?.bg3}`}} />
    </Row>
};



const RelationEndpoints = ({ relation, colors }) => {
    const sourceEntity = useEntitiesStore((s) => relation ? s.byId[relation.source] : null);
    const targetEntity = useEntitiesStore((s) => relation ? s.byId[relation.target] : null);
    const sourceDoc = useDocumentsStore((s) => relation ? s.byId[relation.source] : null);
    const targetDoc = useDocumentsStore((s) => relation ? s.byId[relation.target] : null);

    const source = sourceEntity || sourceDoc;
    const target = targetEntity || targetDoc;
    const sourceIsDoc = !sourceEntity && !!sourceDoc;
    const targetIsDoc = !targetEntity && !!targetDoc;

    const getEntityColor = useGetEntityColor(colors);

    const onSelect = useCallback((id) => {
        const updateState = useStateStore.getState().update;
        updateState({ openedId: id });
    }, []);

    const sourceIcon = sourceIsDoc ? 'document' : (source?.subtype || source?.type || 'entity');
    const sourceIcon2 = sourceIsDoc ? null : (source?.type || 'entity');
    const sourceName = sourceIsDoc ? (source?.title || 'Untitled') : (source?.name || 'Unknown');
    const sourceColor = sourceIsDoc ? (source?.data?.color || colors?.text_dark) : getEntityColor(source);

    const targetIcon = targetIsDoc ? 'document' : (target?.subtype || target?.type || 'entity');
    const targetIcon2 = targetIsDoc ? null : (target?.type || 'entity');
    const targetName = targetIsDoc ? (target?.title || 'Untitled') : (target?.name || 'Unknown');
    const targetColor = targetIsDoc ? (target?.data?.color || colors?.text_dark) : getEntityColor(target);


    return <Column style={{borderBottom: `2px solid ${colors?.bg}`}}>
        <Row style={{margin: 5}}>
            <div>Source</div>
            <GSpacer />
            <Icon value={sourceIcon} value2={sourceIcon2} fillOnHover={true} hvColor={sourceColor} 
                label={sourceName} style={{borderRadius: 3, padding: '0px 10px 0px 5px'}} bg={colors?.bg2} hvBg={colors?.bg3} 
                onClick={() => onSelect(relation?.source)} />
        </Row>

        <Row style={{margin: '0px 5px 5px 5px'}}>
            <div>Target</div>
            <GSpacer />
            <Icon value={targetIcon} value2={targetIcon2} fillOnHover={true} hvColor={targetColor} 
                label={targetName} style={{borderRadius: 3, padding: '0px 10px 0px 5px'}} bg={colors?.bg2} hvBg={colors?.bg3} 
                onClick={() => onSelect(relation?.target)} />
        </Row>
    
    </Column>
};



const DocumentParent = ({ doc, colors }) => {
    const parentEntity = useEntitiesStore((s) => doc?.parent_id ? s.byId[doc.parent_id] : null);
    const getEntityColor = useGetEntityColor(colors);

    const onSelect = useCallback(() => {
        if (!parentEntity) return;
        const updateState = useStateStore.getState().update;
        updateState({ openedId: parentEntity.id });
    }, [parentEntity]);

    const onReassign = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('select-entity-menu', {
            type: 'select-entity-menu',
            position: { x: e.clientX, y: e.clientY },
            anchorRect: e.target.getBoundingClientRect(),
            onSelectEntity: (entity) => {
                useDocumentsStore.getState().update(doc.id, { parent_id: entity.id });
            },
        });
    }, [doc?.id]);

    return <Column style={{borderBottom: `2px solid ${colors?.bg}`}}>
        <Row style={{margin: 5, alignItems: 'center'}}>
            <div>Parent</div>
            <GSpacer />
            {parentEntity 
                ? <Icon value={parentEntity?.subtype} value2={parentEntity?.type || 'entity'} fillOnHover={true} hvColor={getEntityColor(parentEntity)} 
                    label={parentEntity?.name} style={{borderRadius: 3, padding: '0px 10px 0px 5px'}} bg={colors?.bg2} hvBg={colors?.bg3} 
                    onClick={onSelect} />
                : <Icon value='warning' label='Unclaimed' style={{borderRadius: 3, padding: '0px 10px 0px 5px'}} bg={colors?.bg2} hvBg={colors?.bg3}
                    color={colors?.yellow} onClick={onReassign} />
            }
            <Icon value='link' size='1em' hvBg={colors?.bg3} style={{padding: 3, borderRadius: 3, marginLeft: 2}} onClick={onReassign} title='Reassign Parent' />
        </Row>
    </Column>
};



const SectionsBar = ({ type, entity, relation, doc, colors, openedId, insertSection }) => {

    const item = entity || relation || doc;

    const lastUpdatedLabel = useMemo(() => {
        if (!item?.updated_at) return null;
        return new Date(item.updated_at).toLocaleString();
    }, [item?.updated_at]);

    return <Column style={{margin: '20px auto', gap: 8}}>
        <Row>
            <i style={{margin: 'auto', fontSize: '0.9em'}}>Create New Section</i>
        </Row>
        <Row style={{ margin: '0px auto', borderRadius: 5, gap: 2, overflow: 'hidden', flexShrink: 0}}>
            <Row style={{background: colors?.bg2}}>
                <Icon value='snippet' style={{padding: 5}} hvBg={colors?.bg3} onClick={() => insertSection('snippet')} size='1.2em' />
                <Icon value='inventory' style={{padding: 5}} hvBg={colors?.bg3} onClick={() => insertSection('inventory')} size='1.2em' />
                <Icon value='dataset' style={{padding: 5}} hvBg={colors?.bg3} onClick={() => insertSection('dataset')} size='1.2em' />
                <Icon value='tasks' style={{padding: 5}} hvBg={colors?.bg3} onClick={() => insertSection('tasks')} size='1.2em' />
            </Row>

            <Row style={{background: colors?.bg2}}>
                <Icon value='audio' style={{padding: 5}} hvBg={colors?.bg3} onClick={() => insertSection('audio')} size='1.2em' />
                {/* <div style={{borderLeft: `2px solid ${colors?.bg1}`, height: '100%'}} />*/}
                <Icon value='gallery' style={{padding: 5}} hvBg={colors?.bg3} onClick={() => insertSection('gallery')} size='1.2em' />
            
            </Row>
            <Row style={{background: colors?.bg2}}>
                <Icon value='sequence' style={{padding: 6}} hvBg={colors?.bg3} onClick={() => insertSection('sequence')} size='1.1em' />
                
            </Row>
        </Row>
        {lastUpdatedLabel && 
            <Row style={{margin: '0px auto'}}>
                <i style={{fontSize: '0.75em', color: colors?.text_dark, opacity: 0.6}}>Last Updated: {lastUpdatedLabel}</i>
            </Row>
        }
    </Column>
};













const ControlBar = ({ type, openedId, relation, entity, doc, colors }) => {

    const item = entity || relation || doc;
    const canEdit = true;

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const handleDelete = () => {
            closeMenu('custom-menu');

            if (type === 'entity') {
                openMenu('delete-entity-menu', {
                    type: 'delete-entity-menu',
                    position: {
                        x: e.clientX,
                        y: e.clientY
                    },
                    entity: entity
                });
            } else 
            if (type === 'relation') {
                openMenu('delete-relation-menu', {
                    type: 'delete-relation-menu',
                    position: {
                        x: e.clientX,
                        y: e.clientY
                    },
                    relation: relation
                });
            } else
            if (type === 'document') {
                const del = useDocumentsStore.getState().delete;
                del([doc.id]);
                const updateState = useStateStore.getState().update;
                updateState({ openedId: null });
                closeMenu('custom-menu');
            }
        };


        const onSaveTemplate = () => {
            if (!item) return;
            const updateState = useStateStore.getState().update;
            const currentTemplates = useStateStore.getState().state?.entityTemplates || [];

            // Deep-clone sections with fresh IDs so the template is independent
            const clonedSections = (item.data?.sections || []).map(s => ({
                ...s,
                id: `property-${ID()}`,
                ...(s.items ? { items: s.items.map(it => ({ ...it, id: `li-${ID()}` })) } : {})
            }));

            const template = {
                id: `tpl-${ID()}`,
                name: item.name || capitalize(item.subtype || item.type || 'Entity'),
                type: item.type || null,
                subtype: item.subtype || null,
                data: {
                    ...(item.data || {}),
                    sections: clonedSections,
                }
            };
            // Remove entity-specific keys that shouldn't be templated
            delete template.data.color;
            delete template.data.profileImage;

            updateState({ entityTemplates: [...currentTemplates, template] });
            closeMenu('custom-menu');
        };


        const onOpenTemplates = () => {
            const currentTemplates = useStateStore.getState().state?.entityTemplates || [];
            closeMenu('custom-menu');

            const collection = currentTemplates.map(t => ({
                label: t.name || 'Untitled Template',
                icon: t.subtype || t.type || 'entity',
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
                                    const latest = useStateStore.getState().state?.entityTemplates || [];
                                    updateState({ entityTemplates: latest.filter(tp => tp.id !== t.id) });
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
                    if (!item || !selected.templateData) return;
                    const tpl = selected.templateData;

                    // Clone sections with fresh IDs
                    const clonedSections = (tpl.data?.sections || []).map(s => ({
                        ...s,
                        id: `property-${ID()}`,
                        ...(s.items ? { items: s.items.map(it => ({ ...it, id: `li-${ID()}` })) } : {})
                    }));

                    const patch = {
                        type: tpl.type || item.type,
                        subtype: tpl.subtype || null,
                        data: {
                            ...(item.data || {}),
                            ...(tpl.data || {}),
                            sections: clonedSections,
                        }
                    };

                    if (type === 'entity' && entity) {
                        const updateEntity = useEntitiesStore.getState().update;
                        updateEntity(entity.id, patch);
                    } else if (type === 'relation' && relation) {
                        const updateRelation = useRelationsStore.getState().update;
                        updateRelation(relation.id, patch);
                    } else if (type === 'document' && doc) {
                        const updateDocument = useDocumentsStore.getState().update;
                        updateDocument(doc.id, { data: { ...(doc.data || {}), ...patch.data } });
                    }
                },
            });
        };


        const onCopyId = () => {
            if (openedId) navigator.clipboard.writeText(openedId);
            closeMenu('custom-menu');
        };

        const sections = [];
        if (canEdit) {
            sections.push({ bottomBorder: true, options: [
                { label: 'Copy ID', icon: 'copy', action: onCopyId },
                { label: 'Save as Template', icon: 'save', action: onSaveTemplate },
                { label: 'Templates', icon: 'right', action: onOpenTemplates },
            ] });
            sections.push({ bottomBorder: false, options: [
                { label: 'Delete', icon: 'delete', action: handleDelete, colors, color: colors?.red },
            ] });
        } else {
            sections.push({ bottomBorder: false, options: [
                { label: 'Copy ID', icon: 'copy', action: onCopyId },
                { label: 'Templates', icon: 'right', action: onOpenTemplates },
            ] });
        }

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections,
        })
    }, [entity, relation, doc, item, type, colors, canEdit]);


    const pinnedIds = useStateStore((s) => s.state.pinnedIds || STATIC_ARRAY);

    const togglePinned = useCallback(() => {
        const updateState = useStateStore.getState().update;

        let newPinnedIds = [...pinnedIds];
        if (pinnedIds.includes(openedId)) {
            newPinnedIds = newPinnedIds.filter(id => id !== openedId);
        } else {
            newPinnedIds.push(openedId);
        }
        updateState({ pinnedIds: newPinnedIds });
    }, [openedId, pinnedIds]);

    const isPinned = pinnedIds.includes(openedId);



    const handleClose = useCallback(() => {
        const updateState = useStateStore.getState().update;
        let openedId = null;
        updateState({ openedId });
    }, []);


    const toggleShowProfileImage = useCallback(() => {
        const updateEntities = useEntitiesStore.getState().update;
        const updateRelations = useRelationsStore.getState().update;

        if (type === 'entity' && entity) {
            updateEntities(entity.id, {
                data: {
                    ...(entity.data || {}),
                    showProfileImage: item?.data?.showProfileImage === false
                }
            });
        } else if (type === 'relation' && relation) {
            updateRelations(relation.id, {
                data: {
                    ...(relation.data || {}),
                    showProfileImage: item?.data?.showProfileImage === false
                }
            });
        } else if (type === 'document' && doc) {
            const updateDocument = useDocumentsStore.getState().update;
            updateDocument(doc.id, {
                data: {
                    ...(doc.data || {}),
                    showProfileImage: item?.data?.showProfileImage === false
                }
            });
        }
    }, [type, entity, relation, doc, item?.data?.showProfileImage]);


    const toggleShowTags = useCallback(() => {
        const updateEntities = useEntitiesStore.getState().update;
        const updateRelations = useRelationsStore.getState().update;

        if (type === 'entity' && entity) {
            updateEntities(entity.id, {
                data: {
                    ...(entity.data || {}),
                    showTags: !item?.data?.showTags
                }
            });
        } else if (type === 'relation' && relation) {
            updateRelations(relation.id, {
                data: {
                    ...(relation.data || {}),
                    showTags: !item?.data?.showTags
                }
            });
        } else if (type === 'document' && doc) {
            const updateDocument = useDocumentsStore.getState().update;
            updateDocument(doc.id, {
                data: {
                    ...(doc.data || {}),
                    showTags: !item?.data?.showTags
                }
            });
        }
    }, [type, entity, relation, doc, item?.data?.showTags]);


    return <Row style={{background: colors?.bg2, borderTop: `2px solid ${colors?.bg}`}}>
        <Icon value='right' style={{padding: 5, borderRight: `2px solid ${colors?.bg}`}} hvBg={colors?.bg3} size='1.1em' onClick={handleClose} color={colors?.red} />
        
        <GSpacer />

        {canEdit && <Icon value='image' style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`}} hvBg={colors?.bg3} size='1.2em' selected={item?.data?.showProfileImage !== false} onClick={toggleShowProfileImage} fillOnHover={true} />}
        {canEdit && <Icon value='tag' style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`}} hvBg={colors?.bg3} size='1.2em' selected={item?.data?.showTags} onClick={toggleShowTags} fillOnHover={true} />}
        <Icon value='pin' style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`}} hvBg={colors?.bg3} size='1.2em' fillOnHover={true} selected={isPinned} onClick={togglePinned} />
        <Icon value='options' style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`}} hvBg={colors?.bg3} size='1.2em' 
            onClick={openOptions} />
    </Row>
}

export default OpenedProperties