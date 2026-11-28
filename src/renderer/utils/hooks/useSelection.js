import { useCallback } from "react";
import { useMenuStore } from "../../stores/useMenuStore";



export const useSelectEntity = (params=[], callback=()=>{}) => useCallback((e, entityIds, forceOrder) => {
    const openMenu = useMenuStore.getState().openRoot;
    openMenu('select-entity-menu', {
        type: 'select-entity-menu',
        anchorRect: e.target.getBoundingClientRect(),
        position: {
            x: e.clientX,
            y: e.clientY,
        },
        onSelectEntity: callback,
        entityIds,
        forceOrder,
        selected: { id: null }
    });
}, [...params, callback]);




export const useSelectWorkspace = (params=[], callback=()=>{}) => useCallback((e, selectedWorkspace) => {
    const openMenu = useMenuStore.getState().openRoot;
    openMenu('select-workspace-menu', {
        type: 'select-workspace-menu',
        anchorRect: e.target.getBoundingClientRect(),
        position: {
            x: e.clientX,
            y: e.clientY,
        },
        onSelectWorkspace: callback,
        selectedWorkspace
    })
}, [...params, callback]);