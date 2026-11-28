import { useCallback, useMemo } from "react";
import { Column, Icon } from "../common/dom"
import { useImage } from "../utils/hooks/useImage";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useRelationsStore } from "../stores/useRelationsStore";import { useDocumentsStore } from '../stores/useDocumentsStore';import { useMenuStore } from "../stores/useMenuStore";
import { useNotificationStore } from "../stores/useNotificationStore";







export const ProfileImage = ({ type, entity, relation, doc, colors }) => {

    const profileImagePath = useMemo(() => {
        if (type === 'entity' && entity) {
            return entity.data?.profileImagePath || null;
        } else if (type === 'relation' && relation) {
            return relation.data?.profileImagePath || null;
        } else if (type === 'document' && doc) {
            return doc.data?.profileImagePath || null;
        }
        return null;
    }, [type, entity, relation, doc]);

    const imgData = useImage(profileImagePath);
    const notify = useNotificationStore((s) => s.notify);



    const handleDrop = useCallback((e) => {
        e.preventDefault();
        let relFiles = e.dataTransfer.getData('application/file-path');
        let fileKind = e.dataTransfer.getData('application/file-kind');
        if (!['image', 'gif'].includes(fileKind)) return; // Only accept files for profile images

        if (relFiles) {
            if (type === 'entity' && entity) {
                const updateEntity = useEntitiesStore.getState().update;
                updateEntity(entity.id, {
                    data: {
                        ...(entity.data || {}),
                        profileImagePath: relFiles
                    }
                });
                notify({ type: 'success', message: 'Updated profile image' });
            } else if (type === 'relation' && relation) {
                const updateRelation = useRelationsStore.getState().update;
                updateRelation(relation.id, {
                    data: {
                        ...(relation.data || {}),
                        profileImagePath: relFiles
                    }
                });
                notify({ type: 'success', message: 'Updated profile image' });
            } else if (type === 'document' && doc) {
                const updateDocument = useDocumentsStore.getState().update;
                updateDocument(doc.id, {
                    data: {
                        ...(doc.data || {}),
                        profileImagePath: relFiles
                    }
                });
                notify({ type: 'success', message: 'Updated profile image' });
            }
        };
    }, [type, entity, relation, doc]);



    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const onRemove = () => {
            if (type === 'entity' && entity) {
                const updateEntity = useEntitiesStore.getState().update;
                updateEntity(entity.id, {
                    data: {
                        ...(entity.data || {}),
                        profileImagePath: null
                    }
                });
                notify({ type: 'success', message: 'Removed profile image' });
            } else if (type === 'relation' && relation) {
                const updateRelation = useRelationsStore.getState().update;
                updateRelation(relation.id, {
                    data: {
                        ...(relation.data || {}),
                        profileImagePath: null
                    }
                });
                notify({ type: 'success', message: 'Removed profile image' });
            } else if (type === 'document' && doc) {
                const updateDocument = useDocumentsStore.getState().update;
                updateDocument(doc.id, {
                    data: {
                        ...(doc.data || {}),
                        profileImagePath: null
                    }
                });
                notify({ type: 'success', message: 'Removed profile image' });
            }
            closeMenu('custom-menu');
        };




        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: false, options: [
                    { label: 'Remove Image', icon: 'delete', action: onRemove, colors, color: colors?.red },
                ] }
            ]
        })
    }, [colors, entity, relation, doc, type, notify]);



    return <Column style={{borderBottom: `2px solid ${colors?.bg}`}} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop} >
        {imgData.src && <img src={imgData.src} alt='Profile' style={{width: '100%'}} onContextMenu={openOptions}/>}
        {!imgData.src && <Icon value='image' label='No Image (Drag + Drop)' style={{padding: 5}} 
            />}
    </Column>
};