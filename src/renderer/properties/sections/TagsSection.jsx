import { useCallback, useMemo, useRef, useState } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { Input } from "../../common/input";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { capitalize, getAllProjectTags } from "../../utils/helpers";
import { StaggerRow, StaggerRowItem } from "../../common/animate";





export const TagsSection = ({ entity, relation, doc, type, colors }) => {

    const item = entity || relation || doc;

    const [addingTag, setAddingTag] = useState(false);
    const [inputValue, setInputValue] = useState('');

    const tags = useMemo(() => {
        return item.data?.tags || [];
    }, [item]);


    const addTag = useCallback((newTag) => {
        if (!newTag) return;

        newTag = newTag.trim().toLowerCase();
        if (!newTag) return;

        const currentTags = item.data?.tags || [];
        if (currentTags.includes(newTag)) return;

        const updatedTags = [...currentTags, newTag];

        if (type === 'entity') {
            const updateEntity = useEntitiesStore.getState().update;
            updateEntity(entity.id, {
                data: {
                    ...(entity.data || {}),
                    tags: updatedTags
                }
            });
        } else 
        if (type === 'relation') {
            const updateRelation = useRelationsStore.getState().update;
            updateRelation(relation.id, {
                data: {
                    ...(relation.data || {}),
                    tags: updatedTags
                }
            });
        } else
        if (type === 'document') {
            const updateDocument = useDocumentsStore.getState().update;
            updateDocument(doc.id, {
                data: {
                    ...(doc.data || {}),
                    tags: updatedTags
                }
            });
        };
        setInputValue('');
        setAddingTag(false);
    }, [item, type, entity, relation, doc]);




    const selectTag = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const currentTags = item.data?.tags || [];

        const collection = getAllProjectTags()
            .filter((tag) => !currentTags.includes(tag))
            .map(t => ({ id: t, label: capitalize(t), value: t }));

        openMenu('tag-selection', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
            onSelect: (item) => {
                setInputValue(capitalize(item.value));
                closeMenu('tag-selection');
            }
        });
    }, [item, type, entity, relation]);

    
    const onTagMenu = useCallback((e, tag) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        openMenu('tag-item-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'Remove Tag', icon: 'delete', color: colors?.red, action: () => {
                        const currentTags = item.data?.tags || [];
                        const updatedTags = currentTags.filter(t => t !== tag);

                        if (type === 'entity') {
                            const updateEntity = useEntitiesStore.getState().update;
                            updateEntity(entity.id, {
                                data: {
                                    ...(entity.data || {}),
                                    tags: updatedTags
                                }
                            });
                        } else 
                        if (type === 'relation') {
                            const updateRelation = useRelationsStore.getState().update;
                            updateRelation(relation.id, {
                                data: {
                                    ...(relation.data || {}),
                                    tags: updatedTags
                                }
                            });
                        } else
                        if (type === 'document') {
                            const updateDocument = useDocumentsStore.getState().update;
                            updateDocument(doc.id, {
                                data: {
                                    ...(doc.data || {}),
                                    tags: updatedTags
                                }
                            });
                        }

                        closeMenu('tag-item-menu');
                    }}
                ]}
            ]
        });
    }, [item, type, entity, relation, doc, colors]);



    return <Column style={{borderBottom: `2px solid ${colors?.bg}`, padding: 2}}>
        <Row style={{color: colors?.text, padding: '0px 5px', alignItems: 'center', flexWrap: 'wrap', gap: 2}}>
            <Icon value='tag' size='1.1em' selected={true} fillOnHover={true} hvColor={colors?.violet} color={colors?.violet} style={{marginRight: 4}} />
            
            <Row staggerDelay={0.05} style={{display: 'flex', flexWrap: 'wrap', gap: 2}}>
                {tags?.map((tag, index) => 
                    <TagItem key={'tag-' + tag} tag={tag} colors={colors} onContextMenu={(e) => onTagMenu(e, tag)} />
                )}
            </Row>

            <Icon value='add' size='1.1em' onClick={() => setAddingTag(true)} />
        </Row>

        {addingTag && <Row style={{margin: 2}}>
            <Icon value='close' size='1em' color={colors?.red} onClick={() => setAddingTag(false)} style={{padding: 3}} />
            <Input value={inputValue} onChange={setInputValue} style={{flexGrow: 1, border: 'none'}} placeholder='New Tag' />
            
            <Icon value='down' size='1em' style={{padding: 3}} onClick={selectTag} />
            <Icon value='save' size='1em' color={colors?.green} style={{padding: 3}} onClick={() => addTag(inputValue)} />
        </Row>}
    </Column>
};



const TagItem = ({ tag, colors, onContextMenu }) => {
    return <Row style={{fontSize: '0.9em', background: colors?.bg2, padding: '2px 5px', borderRadius: 3, alignItems: 'center', gap: 2, color: colors?.violet, cursor: 'pointer'}} onContextMenu={onContextMenu}>
        <div>#</div>
        <div>{capitalize(tag)}</div>
    </Row>
};