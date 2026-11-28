import { useEffect, useRef } from "react";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useStateStore } from "../../stores/useStateStore";
import { useProjectStore } from "../../stores/useProjectStore";
import { useConfigStore } from "../../stores/useConfigStore";
import { useSequenceStore } from "../../stores/useSequenceStore";
import { useNotificationStore } from "../../stores/useNotificationStore";


const _pcTag = '[ProjectController]';

export const useProjectController = (projectPath) => {
    const lastOpenedRef = useRef(null);
    const loadEntities = useEntitiesStore((s) => s.loadAll);
    const loadRelations = useRelationsStore((s) => s.loadAll);
    const loadDocuments = useDocumentsStore((s) => s.loadAll);
    const loadProjectMeta = useProjectStore((s) => s.load);


    useEffect(() => {
        console.log(_pcTag, 'effect triggered', { projectPath, lastOpened: lastOpenedRef.current });

        if (!projectPath) {
            console.warn(_pcTag, 'no projectPath — skipping');
            return;
        }

        // guard against StrictMode double-effect + redundant opens
        if (lastOpenedRef.current === projectPath) {
            console.log(_pcTag, 'skipping — already opened this path');
            return;
        }
        lastOpenedRef.current = projectPath;

        let cancelled = false;
        const t0 = performance.now();

        (async () => {
            try {
                console.log(_pcTag, '[1/6] project.open...', projectPath);
                const proj = await window.api.project.open(projectPath);
                console.log(_pcTag, '[1/6] project.open done', { proj: !!proj, elapsed: (performance.now() - t0).toFixed(0) + 'ms' });
                if (cancelled) { console.warn(_pcTag, 'cancelled after project.open'); return; }

                console.log(_pcTag, '[2/6] loadProjectMeta...');
                await loadProjectMeta(projectPath, { refresh: true });
                const projectId = useProjectStore.getState().project?.id;
                console.log(_pcTag, '[2/6] loadProjectMeta done', { projectId, elapsed: (performance.now() - t0).toFixed(0) + 'ms' });
                if (cancelled) { console.warn(_pcTag, 'cancelled after loadProjectMeta'); return; }

                // now that main process has "current project", state:get works
                console.log(_pcTag, '[3/6] loadState...');
                let loadProjectState = useStateStore.getState().load;
                await loadProjectState(projectPath, { refresh: true });
                const stateStoreSnap = useStateStore.getState();
                console.log(_pcTag, '[3/6] loadState done', { 
                    hasState: !!stateStoreSnap.state, 
                    isLoaded: stateStoreSnap.isLoaded, 
                    error: stateStoreSnap.error,
                    hasUI: !!stateStoreSnap.state?.ui,
                    hasLayouts: !!stateStoreSnap.state?.layouts,
                    elapsed: (performance.now() - t0).toFixed(0) + 'ms'
                });
                if (cancelled) { console.warn(_pcTag, 'cancelled after loadState'); return; }

                console.log(_pcTag, '[4/6] loadEntities...');
                await loadEntities(projectPath, { includeDeleted: true, refresh: true });
                console.log(_pcTag, '[4/6] loadEntities done', { count: useEntitiesStore.getState().allIds.length, elapsed: (performance.now() - t0).toFixed(0) + 'ms' });
                if (cancelled) { console.warn(_pcTag, 'cancelled after loadEntities'); return; }

                console.log(_pcTag, '[5/6] loadRelations...');
                await loadRelations(projectPath, { includeDeleted: true, refresh: true });
                console.log(_pcTag, '[5/6] loadRelations done', { count: useRelationsStore.getState().allIds.length, elapsed: (performance.now() - t0).toFixed(0) + 'ms' });
                if (cancelled) { console.warn(_pcTag, 'cancelled after loadRelations'); return; }

                console.log(_pcTag, '[6/6] loadDocuments...');
                await loadDocuments(projectPath, { includeDeleted: true, refresh: true });
                console.log(_pcTag, '[6/6] loadDocuments done', { count: useDocumentsStore.getState().allIds.length, elapsed: (performance.now() - t0).toFixed(0) + 'ms' });
                if (cancelled) { console.warn(_pcTag, 'cancelled after loadDocuments'); return; }

                console.log(_pcTag, '✅ ALL STORES LOADED', { totalElapsed: (performance.now() - t0).toFixed(0) + 'ms' });

                // Auto-run sequence on load if configured
                const runSequenceOnLoad = useProjectStore.getState().project?.runSequenceOnLoad;
                if (runSequenceOnLoad?.sectionId) {
                    const { entityId, sectionId } = runSequenceOnLoad;
                    const { byId: entById } = useEntitiesStore.getState();
                    const { byId: relById } = useRelationsStore.getState();
                    const { byId: docById } = useDocumentsStore.getState();
                    const item = entById[entityId] || relById[entityId] || docById[entityId];
                    const section = item?.data?.sections?.find(s => s.id === sectionId);
                    if (section?.items?.length > 0) {
                        console.log(_pcTag, '▶ Running sequence on load', { entityId, sectionId });

                        // Write-back callback: any changes made during playback (moving dots,
                        // resizing, capturing state) are persisted back to the source entity/relation/doc.
                        const onUpdateStep = (stepId, patch) => {
                            const { byId: ents } = useEntitiesStore.getState();
                            const { byId: rels } = useRelationsStore.getState();
                            const { byId: docs } = useDocumentsStore.getState();
                            const liveItem = ents[entityId] || rels[entityId] || docs[entityId];
                            if (!liveItem) return;

                            const liveSections = liveItem.data?.sections || [];
                            const secIdx = liveSections.findIndex(s => s.id === sectionId);
                            if (secIdx === -1) return;

                            const liveSection = liveSections[secIdx];
                            const updatedItems = (liveSection?.items || []).map(step =>
                                step?.id === stepId ? { ...step, ...patch } : step
                            );
                            const updatedSections = [...liveSections];
                            updatedSections[secIdx] = { ...liveSection, items: updatedItems };
                            const updatedData = { data: { ...(liveItem.data || {}), sections: updatedSections } };

                            if (ents[entityId]) {
                                useEntitiesStore.getState().update(entityId, updatedData);
                            } else if (rels[entityId]) {
                                useRelationsStore.getState().update(entityId, updatedData);
                            } else {
                                useDocumentsStore.getState().update(entityId, updatedData);
                            }
                        };

                        const linked = section.linkedSequences?.length > 0 ? section.linkedSequences : null;
                        const meta = { ownerEntityId: entityId, sequenceName: section?.name || null };
                        useSequenceStore.getState().prepare(section.items, onUpdateStep, linked, meta);
                    }
                }
            } catch (err) {
                console.error(_pcTag, '❌ FAILED during project open sequence', err, { elapsed: (performance.now() - t0).toFixed(0) + 'ms' });
                useNotificationStore.getState().notify({ type: 'error', message: `Failed to open project: ${err?.message || 'Unknown error'}` });
                useConfigStore.getState().update({ lastOpenedProjectPath: null });
                // Reset the guard so the user can retry opening the same project path
                // without having to navigate away first.
                lastOpenedRef.current = null;
            }
        })();

        // Optional: close project when switching/unmounting
        return () => {
            console.log(_pcTag, 'cleanup — marking cancelled', { projectPath });
            cancelled = true;
            // If you want to close on unmount/switch, uncomment:
            // window.api.project.close?.();
            // lastOpenedRef.current = null;
        };
    }, [projectPath, loadEntities, loadRelations, loadDocuments]);
};