import { useCallback, useMemo, useRef } from "react";
import { Column, Icon, Row } from "../common/dom"
import { ParagraphSection } from "../workspaces/editor/sections/ParagraphSection";
import { useMentionResolver, useMentionsOnSectionsChange } from "../workspaces/editor/utils/mention";
import { useGetEntityColor } from "../utils/hooks/useColorManagement";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useRelationsStore } from "../stores/useRelationsStore";import { useDocumentsStore } from '../stores/useDocumentsStore';



export const Description = ({ type, entity, relation, doc, colors }) => {
    const descRef = useRef(null);
    const getEntityColor = useGetEntityColor(colors);

    const description = useMemo(() => {
        let output = '';

        if (type === 'entity' && entity) {
            output = entity.data?.description || '';
        } else if (type === 'relation' && relation) {
            output = relation.data?.description || '';
        } else if (type === 'document' && doc) {
            output = doc.data?.description || '';
        };

        if (typeof output === 'object') {
            output = output?.content || '';
        };
        return output;
    }, [type, entity, relation, doc]);


    const handleUpdate = useCallback((_, patch) => {
        if (type === 'entity' && entity) {
            const updateEntity = useEntitiesStore.getState().update;
            updateEntity(entity.id, {
                data: {
                    ...(entity.data || {}),
                    description: patch.content
                }
            });
        } else if (type === 'relation' && relation) {
            const updateRelation = useRelationsStore.getState().update;
            updateRelation(relation.id, {
                data: {
                    ...(relation.data || {}),
                    description: patch.content
                }
            });
        } else if (type === 'document' && doc) {
            const updateDocument = useDocumentsStore.getState().update;
            updateDocument(doc.id, {
                data: {
                    ...(doc.data || {}),
                    description: patch.content
                }
            });
        }
    }, [type, entity, relation, doc]);




    const descSections = useMemo(() => [{ id: 'description', content: description }], [description]);

    const resolveMention = useMentionResolver(colors, getEntityColor);
    useMentionsOnSectionsChange(descRef, descSections, resolveMention);


    return <Column ref={descRef} style={{borderBottom: `2px solid ${colors?.bg}`}}>
        <Row style={{background: colors?.bg3, color: colors?.text, gap: 5, padding: '0px 5px', alignItems: 'center'}}>
            <Icon value='snippet' size='1.1em' selected={true} fillOnHover={true} style={{padding: 3}} />
            <b>Description</b>
        </Row>

        <Column style={{border: `2px solid ${colors?.bg1}`, background: colors?.bg}}>
            <ParagraphSection 
                section={{ id: 'description', content: description }}
                updateSection={handleUpdate}
                isIsolated={true}
                padding={'5px 10px'}
                fontSize={14}
                colors={colors}
                entityId={entity?.id || doc?.id}
            />
        </Column>
    </Column>
};