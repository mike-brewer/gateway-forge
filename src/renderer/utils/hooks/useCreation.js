import { useCallback } from "react";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useStateStore } from "../../stores/useStateStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { ID } from "../helpers";




export const useCreateDocument = (entityId, callback=()=>{}) => useCallback(async (layoutIndex) => {
    const createDocument = useDocumentsStore.getState().create;
    const createEntity = useEntitiesStore.getState().create;
    const notify = useNotificationStore.getState().notify;

    let parent_id = entityId;
    if (!parent_id) {
        parent_id = ID();
    };
    let doc_id = ID();

    try {
        await createDocument({
            id: doc_id,
            title: 'Untitled',
            parent_id: parent_id,
            parent_type: 'entity',
            sections: [
                { id: ID(), type: 'paragraph', content: '' }
            ]
        })

        if (!entityId) {
            await createEntity({
                id: parent_id,
                name: 'New Entity',
                type: 'document',
            });
        };

        await useStateStore.getState().setOpenedDocument(layoutIndex, parent_id, doc_id);
        notify({ type: 'success', message: 'Created new document' });
        callback?.(parent_id, doc_id);
    } catch (error) {
        console.error('Failed to create document:', error);
        notify({ type: 'error', message: 'Failed to create document' });
    }
}, [entityId, callback]);