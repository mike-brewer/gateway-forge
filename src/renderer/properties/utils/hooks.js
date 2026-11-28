import { useCallback } from "react";
import { useTypesStore } from "../../stores/useTypesStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { capitalize, ID } from "../../utils/helpers";






export const useSelectType = (type, entity, relation) => useCallback((e) => {
    let types = useTypesStore.getState().types;
    const bucketKey = (type === 'entity') ? 'entity' : 'relation';
    const bucket = types?.[bucketKey] || {};

    let collection = Object.keys(bucket)
        .sort((a, b) => a.localeCompare(b))
        .map(t => ({
            label: capitalize(t),
            icon: t,
            action: () => {
                const notify = useNotificationStore.getState().notify;
                if (type === 'entity' && entity) {
                    const updateEntity = useEntitiesStore.getState().update;
                    updateEntity(entity.id, { type: t, subtype: null });
                    notify({ type: 'success', message: `Updated type to ${capitalize(t)}` });
                } else if (type === 'relation' && relation) {
                    const updateRelation = useRelationsStore.getState().update;
                    updateRelation(relation.id, { type: t, subtype: null });
                    notify({ type: 'success', message: `Updated relation type to ${capitalize(t)}` });
                };
            }
    }));

    const openMenu = useMenuStore.getState().openRoot;
    openMenu('seleect-type-menu', {
        type: 'selection-menu',
        position: {
            x: e.clientX,
            y: e.clientY
        },
        collection
    });
}, [ type, entity, relation ]);



export const useUpdateType = (type, entity, relation) => useCallback((newType) => {
    let t = newType.trim().toLowerCase().replaceAll(' ', '_');
    if (!t) return;

    if (type === 'entity' && entity) {
        const updateEntity = useEntitiesStore.getState().update;
        updateEntity(entity.id, { type: t });
    } else if (type === 'relation' && relation) {
        const updateRelation = useRelationsStore.getState().update;
        updateRelation(relation.id, { type: t });
    };

    const types = useTypesStore.getState().types;
    const lvl1 = Object.keys(types);
    let exists = lvl1.includes(t);
    if (!exists) {
        let newTypeObj = {
            color: ''
        };
        let updateTypes = useTypesStore.getState().updateTypes;
        if (type === 'entity') {
            let newEntityTypes = {
                ...types?.entity,
                [t]: newTypeObj
            };
            updateTypes({ entity: newEntityTypes });
        } else if (type === 'relation') {
            let newRelationTypes = {
                ...types?.relation,
                [t]: newTypeObj
            };
            updateTypes({ relation: newRelationTypes });
        };
    };
}, [type, entity, relation]);














export const useSelectSubtype = (type, entity, relation) => useCallback((e) => {
    let types = useTypesStore.getState().types;
    const item = entity || relation;
    const bucketKey = (type === 'entity') ? 'entity' : 'relation';
    const bucket = types?.[bucketKey] || {};
    const typeObj = bucket?.[item?.type] || {};
    const subtypes = typeObj?.subtypes || {};

    let collection = Object.keys(subtypes)
        .sort((a, b) => a.localeCompare(b))
        .map(t => ({
            label: capitalize(t),
            icon: t,
            action: () => {
                const notify = useNotificationStore.getState().notify;
                if (type === 'entity' && entity) {
                    const updateEntity = useEntitiesStore.getState().update;
                    updateEntity(entity.id, { subtype: t });
                    notify({ type: 'success', message: `Updated subtype to ${capitalize(t)}` });
                } else if (type === 'relation' && relation) {
                    const updateRelation = useRelationsStore.getState().update;
                    updateRelation(relation.id, { subtype: t });
                    notify({ type: 'success', message: `Updated relation subtype to ${capitalize(t)}` });
                };
            }
    }));

    const openMenu = useMenuStore.getState().openRoot;
    openMenu('select-subtype-menu', {
        type: 'selection-menu',
        position: {
            x: e.clientX,
            y: e.clientY
        },
        collection
    });
}, [ type, entity, relation ]);






export const useUpdateSubtype = (type, entity, relation) => useCallback((newSubType) => {
    let t = newSubType.trim().toLowerCase().replaceAll(' ', '_');
    if (!t) return;

    if (type === 'entity' && entity) {
        const updateEntity = useEntitiesStore.getState().update;
        updateEntity(entity.id, { subtype: t });
    } else if (type === 'relation' && relation) {
        const updateRelation = useRelationsStore.getState().update;
        updateRelation(relation.id, { subtype: t });
    };

    const types = useTypesStore.getState().types;
    const bucketKey = (type === 'entity') ? 'entity' : 'relation';
    const bucket = types?.[bucketKey] || {};
    const typeObj = bucket?.[item?.type] || {};
    const subtypes = typeObj?.subtypes || {};
    const lvl2 = Object.keys(subtypes);
    let exists = lvl2.includes(t);
    if (!exists) {
        let newSubtypeObj = {
            color: ''
        };
        let updateTypes = useTypesStore.getState().updateTypes;
        const nextSubtypes = {
            ...subtypes,
            [t]: newSubtypeObj
        };
        const nextTypeObj = {
            ...typeObj,
            subtypes: nextSubtypes
        };
        const nextBucket = {
            ...bucket,
            [item?.type]: nextTypeObj
        };
        if (type === 'entity') {
            updateTypes({ entity: nextBucket });
        } else if (type === 'relation') {
            updateTypes({ relation: nextBucket });
        };
    };
}, [type, entity, relation]);









export const useInsertPropertySection = (type, entity, relation, doc) => useCallback((sectionType) => {
    const notify = useNotificationStore.getState().notify;
    const newSection = {
        id: `property-${ID()}`,
        name: 'New Section',
        type: sectionType
    };

    if (type === 'entity' && entity) {
        const updateEntity = useEntitiesStore.getState().update;
        const sections = entity.data?.sections || [];
        updateEntity(entity.id, {
            data: {
                ...(entity.data || {}),
                sections: [...sections, newSection]
            }
        });
        notify({ type: 'success', message: `Added ${sectionType} section` });
    } else if (type === 'relation' && relation) {
        const updateRelation = useRelationsStore.getState().update;
        const sections = relation.data?.sections || [];
        updateRelation(relation.id, {  
            data: {
                ...(relation.data || {}),
                sections: [...sections, newSection]
            }
        });
        notify({ type: 'success', message: `Added ${sectionType} section` });
    } else if (type === 'document' && doc) {
        const updateDocument = useDocumentsStore.getState().update;
        const sections = doc.data?.sections || [];
        updateDocument(doc.id, {
            data: {
                ...(doc.data || {}),
                sections: [...sections, newSection]
            }
        });
        notify({ type: 'success', message: `Added ${sectionType} section` });
    } 
}, [type, entity, relation, doc]);













export const useUpdatePropertySection = (type, entity, relation, doc) => useCallback((sectionId, patch) => {
    if (type === 'entity' && entity) {
        const updateEntity = useEntitiesStore.getState().update;
        // Read fresh from store — avoids stale closure when rapid writes happen (e.g. card edits + snapshot)
        const freshEntity = useEntitiesStore.getState().byId[entity.id];
        const sections = freshEntity?.data?.sections || [];
        const sectionIndex = sections.findIndex(s => s.id === sectionId);
        if (sectionIndex === -1) return;

        const updatedSections = [...sections];
        updatedSections[sectionIndex] = { ...updatedSections[sectionIndex], ...patch };

        updateEntity(entity.id, {
            data: { ...(freshEntity?.data || {}), sections: updatedSections }
        });
    } else if (type === 'relation' && relation) {
        const updateRelation = useRelationsStore.getState().update;
        const freshRelation = useRelationsStore.getState().byId[relation.id];
        const sections = freshRelation?.data?.sections || [];
        const sectionIndex = sections.findIndex(s => s.id === sectionId);
        if (sectionIndex === -1) return;

        const updatedSections = [...sections];
        updatedSections[sectionIndex] = { ...updatedSections[sectionIndex], ...patch };

        updateRelation(relation.id, {
            data: { ...(freshRelation?.data || {}), sections: updatedSections }
        });
    } else if (type === 'document' && doc) {
        const updateDocument = useDocumentsStore.getState().update;
        const freshDoc = useDocumentsStore.getState().byId[doc.id];
        const sections = freshDoc?.data?.sections || [];
        const sectionIndex = sections.findIndex(s => s.id === sectionId);
        if (sectionIndex === -1) return;

        const updatedSections = [...sections];
        updatedSections[sectionIndex] = { ...updatedSections[sectionIndex], ...patch };

        updateDocument(doc.id, {
            data: { ...(freshDoc?.data || {}), sections: updatedSections }
        });
    } 
}, [type, entity?.id, relation?.id, doc?.id]);







export const useDeletePropertySection = (type, entity, relation, doc) => useCallback((sectionId) => {
    if (type === 'entity' && entity) {
        const updateEntity = useEntitiesStore.getState().update;
        const sections = entity.data?.sections || [];
        const updatedSections = sections.filter(s => s.id !== sectionId);
        updateEntity(entity.id, {
            data: {
                ...(entity.data || {}),
                sections: updatedSections
            }
        });
    } else if (type === 'relation' && relation) {
        const updateRelation = useRelationsStore.getState().update;
        const sections = relation.data?.sections || [];
        const updatedSections = sections.filter(s => s.id !== sectionId);
        updateRelation(relation.id, {  
            data: {
                ...(relation.data || {}),
                sections: updatedSections
            }
        });
    } else if (type === 'document' && doc) {
        const updateDocument = useDocumentsStore.getState().update;
        const sections = doc.data?.sections || [];
        const updatedSections = sections.filter(s => s.id !== sectionId);
        updateDocument(doc.id, {
            data: {
                ...(doc.data || {}),
                sections: updatedSections
            }
        });
    } 
}, [type, entity, relation, doc]);