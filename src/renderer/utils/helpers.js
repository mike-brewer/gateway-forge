import { useConfigStore } from "../stores/useConfigStore";
import { useDocumentsStore } from "../stores/useDocumentsStore";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useRelationsStore } from "../stores/useRelationsStore";
import { useThemeStore } from "../stores/useThemeStore";
import { useTypesStore } from "../stores/useTypesStore";




export const ID = (pattern=[8,4,8,2,8]) => {
    // pattern will be a comma sperarated list of values
    // we will return a random set of upper/lower letters and numbers for each segment
    // and join them with dashes
    const segments = pattern?.map((len) => {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        let segment = '';
        for (let i = 0; i < len; i++) {
            segment += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return segment;
    });
    return segments.join('-');
};



export const capitalize = (str) => {
    return str
        ?.replace(/_/g, " ") // Replace underscores with spaces
        ?.split(" ") // Split into words
        ?.map(word => word.charAt(0).toUpperCase() + word.slice(1)) // Capitalize first letter
        ?.join(" "); // Join words back into a string
};





export const getAllProjectTags = ({ includeDeleted = false } = {}) => {
    const entityState = useEntitiesStore.getState();
    const relationState = useRelationsStore.getState();
    const documentState = useDocumentsStore.getState();

    const items = [
        ...(entityState.allIds || []).map((id) => entityState.byId?.[id]),
        ...(relationState.allIds || []).map((id) => relationState.byId?.[id]),
        ...(documentState.allIds || []).map((id) => documentState.byId?.[id]),
    ].filter(Boolean);

    const allTags = new Set();

    for (const item of items) {
        if (!includeDeleted && item?.deleted_at != null) continue;
        const tags = item?.data?.tags || [];
        for (const tag of tags) {
            if (tag) allTags.add(tag);
        }
    }

    return Array.from(allTags).sort((a, b) => a.localeCompare(b));
};







export function collectContainedEntityIds({
  rootId,
  includeContained,
  containsBySource,
  relationById,
}) {
  const toDelete = new Set();
  if (!rootId) return toDelete;

  // Always delete the root
  toDelete.add(rootId);

  if (!includeContained) return toDelete;

  const stack = [rootId];

  while (stack.length) {
    const srcId = stack.pop();
    const relIds = containsBySource?.[srcId] || [];

    for (const relId of relIds) {
      const rel = relationById?.[relId];
      if (!rel) continue;

      const childId = rel.target;
      if (!childId) continue;

      if (!toDelete.has(childId)) {
        toDelete.add(childId);
        stack.push(childId);
      }
    }
  }

  return toDelete;
}

export function collectRelationIdsForEntities({ entityIdsSet, allRelationsOf }) {
  const relIds = new Set();

  for (const entId of entityIdsSet) {
    const rels = allRelationsOf(entId) || [];
    for (const rel of rels) {
      if (rel?.id) relIds.add(rel.id);
    }
  }

  return Array.from(relIds);
}



export function allRelationsOf(entityId) {
  const { byId, allIds } = useRelationsStore.getState();
  const out = [];

  for (const id of allIds) {
    const r = byId[id];
    if (!r) continue;
    if (r.deleted_at != null) continue;
    if (r.source === entityId || r.target === entityId) out.push(r);
  }

  return out;
}





export function isDescendant(ancestorId, maybeChildId, containsBySource, relationById) {
  if (!ancestorId || !maybeChildId) return false;
  if (ancestorId === maybeChildId) return true; // treat self as invalid

  const visited = new Set();
  const stack = [ancestorId];

  while (stack.length) {
    const cur = stack.pop();
    if (visited.has(cur)) continue;
    visited.add(cur);

    const relIds = containsBySource?.[cur] || [];
    for (const relId of relIds) {
      const rel = relationById?.[relId];
      if (!rel || rel.deleted_at != null) continue;

      const childId = rel.target;
      if (!childId) continue;

      if (childId === maybeChildId) return true;
      if (!visited.has(childId)) stack.push(childId);
    }
  }

  return false;
}











export function updateAllEntityFileReferences (oldRelFiles, newRelFiles) {
    const entityState = useEntitiesStore.getState();
    const allIds = entityState.allIds;
    const byId = entityState.byId;
    const updateEntity = entityState.update;

    for (let i = 0; i < allIds.length; i++) {
        const entId = allIds[i];
        const ent = byId[entId];
        if (!ent) continue;

        let updated = false;
        let newData = { ...(ent.data || {}) };

        for (const [key, value] of Object.entries(newData)) {
            if (value === oldRelFiles) {
                newData[key] = newRelFiles;
                updated = true;
            } else if (Array.isArray(value)) {
                const newArray = value.map((v) => (v === oldRelFiles ? newRelFiles : v));
                if (newArray.some((v, idx) => v !== value[idx])) {
                    newData[key] = newArray;
                    updated = true;
                }
            }
        }

        if (updated) {
            updateEntity(ent.id, { data: newData });
        }
    }
};




export function updateAllRelationFileReferences (oldRelFiles, newRelFiles) {
    const relationState = useRelationsStore.getState();
    const allIds = relationState.allIds;
    const byId = relationState.byId;
    const updateRelation = relationState.update;

    for (let i = 0; i < allIds.length; i++) {
        const relId = allIds[i];
        const rel = byId[relId];
        if (!rel) continue;

        let updated = false;
        let newData = { ...(rel.data || {}) };

        for (const [key, value] of Object.entries(newData)) {
            if (value === oldRelFiles) {
                newData[key] = newRelFiles;
                updated = true;
            } else if (Array.isArray(value)) {
                const newArray = value.map((v) => (v === oldRelFiles ? newRelFiles : v));
                if (newArray.some((v, idx) => v !== value[idx])) {
                    newData[key] = newArray;
                    updated = true;
                }
            }
        }

        if (updated) {
            updateRelation(rel.id, { data: newData });
        }
    }
};








export function updateAllEntityFolderFileReferences (oldRelFiles, newRelFiles) {
    const entityState = useEntitiesStore.getState();
    const allIds = entityState.allIds;
    const byId = entityState.byId;
    const updateEntity = entityState.update;

    // this is looking for any file references that HAVE the folder relFiles as a prefix
    for (let i = 0; i < allIds.length; i++) {
        const entId = allIds[i];
        const ent = byId[entId];
        if (!ent) continue;

        let updated = false;
        let newData = { ...(ent.data || {}) };

        for (const [key, value] of Object.entries(newData)) {
            if (typeof value === 'string' && value.startsWith(oldRelFiles)) {
                newData[key] = value.replace(oldRelFiles, newRelFiles);
                updated = true;
            } else if (Array.isArray(value)) {
                const newArray = value.map((v) => (typeof v === 'string' && v.startsWith(oldRelFiles) ? v.replace(oldRelFiles, newRelFiles) : v));
                if (newArray.some((v, idx) => v !== value[idx])) {
                    newData[key] = newArray;
                    updated = true;
                }
            }
        }

        if (updated) {
            updateEntity(ent.id, { data: newData });
        }
    }
};



export function updateAllRelationFolderFileReferences( oldRelFiles, newRelFiles) {
    const relationState = useRelationsStore.getState();
    const allIds = relationState.allIds;
    const byId = relationState.byId;
    const updateRelation = relationState.update;

    // this is looking for any file references that HAVE the folder relFiles as a prefix
    for (let i = 0; i < allIds.length; i++) {
        const relId = allIds[i];
        const rel = byId[relId];
        if (!rel) continue;

        let updated = false;
        let newData = { ...(rel.data || {}) };

        for (const [key, value] of Object.entries(newData)) {
            if (typeof value === 'string' && value.startsWith(oldRelFiles)) {
                newData[key] = value.replace(oldRelFiles, newRelFiles);
                updated = true;
            } else if (Array.isArray(value)) {
                const newArray = value.map((v) => (typeof v === 'string' && v.startsWith(oldRelFiles) ? v.replace(oldRelFiles, newRelFiles) : v));
                if (newArray.some((v, idx) => v !== value[idx])) {
                    newData[key] = newArray;
                    updated = true;
                }
            }
        }

        if (updated) {
            updateRelation(rel.id, { data: newData });
        }
    }
};





export const clearStores = () => {
    useEntitiesStore.getState().clear();
    useRelationsStore.getState().clear();
    useDocumentsStore.getState().clear();
    useTypesStore.getState().clear();
    useConfigStore.getState().clear();
}





export const getAllEntities = () => {
    const allEntityIds = Object.keys(useEntitiesStore.getState().byId);
    const allEntities = allEntityIds.map((id) => useEntitiesStore.getState().byId[id]);
    return allEntities;
};


export const getAllRelations = () => {
    const allRelationIds = Object.keys(useRelationsStore.getState().byId);
    const allRelations = allRelationIds.map((id) => useRelationsStore.getState().byId[id]);
    return allRelations;
}




export async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    console.log('Text copied to clipboard');
  } catch (err) {
    console.error('Failed to copy: ', err);
  }
};

