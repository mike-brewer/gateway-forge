import { useCallback, useMemo, useRef } from "react";
import { Column, Icon, Row } from "../../../common/dom";
import {
  useContentBlur,
  useContentKeyHandler,
  useContentMouseUp,
  useContentDoubleClick,
  useContentContextMenu,
  useContentUpdateEffect,
  makeCaretMarkerHtml,
} from "../utils/hooks";
import { useMenuStore } from "../../../stores/useMenuStore";
import { usePasteController } from "../utils/usePasteController";

// small id helper (uses crypto if available)
function makeId() {
  return `li-${Math.random().toString(16).slice(2)}-${Date.now().toString(16)}`;
}

const EMPTY_ARRAY = Object.freeze([]);

export function ListSection({
  index,
  section,
  updateSection, // (sectionId, patch)
  insertSection,
  deleteSection,
  colors,
  editorRef,
  isIsolated = false,
  padding = null,
  fontSize = null,
  entityId = null,
  documentId = null,
  layoutIndex = 0
}) {
    const itemsRef = useRef(Array.isArray(section?.items) ? section.items : []);

    // Sync ref eagerly during render (not in useEffect, which fires AFTER render).
    // This ensures the JSX map() below always reads the latest remote CRDT values
    // instead of being "one behind".
    if (Array.isArray(section?.items)) {
        itemsRef.current = section.items;
    }

    const items = itemsRef.current || [];


    if (items?.length === 0) {
        items.push({ id: makeId(), type: "list-item", content: "" });
    }

    // --- "section-like" API, but scoped to section.items ---
    const updateItemSection = useCallback((itemId, patch) => {
        const curItems = Array.isArray(itemsRef.current) ? itemsRef.current : [];
        const idx = curItems.findIndex((it) => it?.id === itemId);
        if (idx < 0) return;

        const nextItems = curItems.slice();
        nextItems[idx] = { ...nextItems[idx], ...patch };

        itemsRef.current = nextItems;
        updateSection(section.id, { items: nextItems });
    }, [section?.id, section?.items, updateSection]);




    // signature matches useInsertSection: (type, afterId, data) => newId
    // we ignore `type` and always insert a list item
    const insertItemSection = useCallback((typeIgnored, afterId, data = {}) => {
        const curItems = Array.isArray(itemsRef.current) ? itemsRef.current : [];
        const newItem = {
            id: makeId(),
            type: "list-item",
            content: "",
            ...data,
        };

        const nextItems = curItems.slice();

        if (afterId) {
            const idx = nextItems.findIndex((it) => it?.id === afterId);
            const insertAt = idx >= 0 ? idx + 1 : nextItems.length;
            nextItems.splice(insertAt, 0, newItem);
        } else {
            nextItems.push(newItem);
        }

        itemsRef.current = nextItems;
        updateSection(section.id, { items: nextItems });
        return newItem.id;
    }, [section?.id, section?.items, updateSection]);




    // signature matches useDeleteSection: (id, options) => mergedIntoId|null
    const deleteItemSection = useCallback((itemId, options = {}) => {
        const curItems = Array.isArray(itemsRef.current) ? itemsRef.current : [];
        const index = curItems.findIndex((it) => it?.id === itemId);
        if (index < 0) return null;

        const item = curItems[index];
        let mergedIntoId = null;

        let nextItems = curItems.filter((it) => it?.id !== itemId);

        // if Backspace-at-start requested a merge, do the same “marker between” trick
        if (options.appendContent) {
            const prev = curItems[index - 1];
            if (prev) {
                mergedIntoId = prev.id;

                const markerHtml = makeCaretMarkerHtml(options.markerId);
                nextItems = nextItems.map((it) => {
                    if (it.id !== prev.id) return it;
                    return {
                        ...it,
                        content: (it.content || "") + markerHtml + (options.appendContent || ""),
                    };
                });
            }
        }

        itemsRef.current = nextItems;
        updateSection(section.id, { items: nextItems });
        return mergedIntoId;
    }, [section?.id, section?.items, updateSection]);



    const parentFunctions = useMemo(() => ({
        updateSection,
        insertSection,
        deleteSection,
        section
    }), [updateSection, insertSection, deleteSection, section]);


    // Atomic split for list items: update current item's content AND insert new
    // item after it in a single updateSection call (avoids double store write flicker).
    const splitItemSection = useCallback((itemId, beforeContent, _type, newData = {}) => {
        const curItems = Array.isArray(itemsRef.current) ? itemsRef.current : [];
        const idx = curItems.findIndex(it => it?.id === itemId);
        if (idx < 0) return null;

        const newItem = { id: makeId(), type: "list-item", content: "", ...newData };
        const nextItems = curItems.slice();
        nextItems[idx] = { ...nextItems[idx], content: beforeContent };
        nextItems.splice(idx + 1, 0, newItem);

        itemsRef.current = nextItems;
        updateSection(section.id, { items: nextItems });
        return newItem.id;
    }, [section?.id, section?.items, updateSection]);


    const selectBulletType = useCallback((e, level) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();


        const onSelect = (type) => {
            let newBulletTypes = {
                ...(section?.bulletTypes || {}),
                [level || 0]: type
            }
            updateSection(section.id, { bulletTypes: newBulletTypes });
            closeMenu('custom-menu');
        };

        openMenu('custom-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            collection: [
                { label: 'Box', icon: 'bullet_square', action: () => onSelect('bullet_square') },
                { label: 'Circle', icon: 'bullet_circle', action: () => onSelect('bullet_circle') },
                { label: 'Label', icon: 'label', action: () => onSelect('label') },
                { label: 'Label 2', icon: 'label_2', action: () => onSelect('label_2') },
                { label: 'Arrow', icon: 'bullet_arrow', action: () => onSelect('bullet_arrow') },
                { label: 'Right', icon: 'right_arrow', action: () => onSelect('right_arrow') },
                { label: 'Double', icon: 'double_right', action: () => onSelect('double_right') },
                { label: 'Dash', icon: 'dash', action: () => onSelect('dash') },
                { label: 'Star', icon: 'bullet_star', action: () => onSelect('bullet_star') },
                { label: 'Diamond', icon: 'diamond', action: () => onSelect('diamond') },
                
            ]
        });
    }, [section?.id, updateSection, section?.bulletTypes]);






    const getBulletIcon = useCallback((level) => {
        const l = level || 0;
        let types = section?.bulletTypes ?? {
            0: 'bullet_arrow'
        };
        return types[l] || 'bullet_arrow';
    }, [section?.bulletTypes]);


 



    return <Column style={{ gap: 2 }}>
        {itemsRef.current?.map((item, idx) => (
            <Row key={item?.id || idx} style={{ gap: 10, alignItems: "start", paddingLeft: (item?.level || 0) * 20 }}>
                {/* bullet */}
                <Icon value={getBulletIcon(item?.level)} onClick={() => updateItemSection(item.id, { selected: !item?.selected })} fillOnHover={true} selected={item?.selected} 
                    onContextMenu={(e) => selectBulletType(e, item?.level)} />

                {/* editable item */}
                <ListItem
                    section={item}
                    colors={colors}
                    editorRef={editorRef}
                    isIsolated={isIsolated}
                    fontSize={fontSize}
                    // plug our list-scoped API into the existing hooks
                    updateSection={updateItemSection}
                    insertSection={insertItemSection}
                    deleteSection={deleteItemSection}
                    splitSection={splitItemSection}
                    parentFunctions={parentFunctions}
                    entityId={entityId}
                    documentId={documentId}
                    layoutIndex={layoutIndex}
                />
            </Row>
        ))}
    </Column>
};



export function ListItem({
  section,
  updateSection,
  insertSection,
  deleteSection,
  splitSection,
  colors,
  editorRef,
  isIsolated = false,
  fontSize = null,
  parentFunctions,
  entityId=null,
  documentId=null,
  layoutIndex=0
}) {
    const ref = useRef();
    const ignoreBlurRef = useRef(false);
    const restoringRef = useRef(false);


    const style = useMemo(() => {
        return {
            outline: "none",
            fontSize,
            flexGrow: 1,
            cursor: 'text'

        };
    }, [fontSize, section?.level]);

    useContentUpdateEffect(ref, section, updateSection, restoringRef, isIsolated, true);
    const onBlur = useContentBlur(ref, ignoreBlurRef, section, updateSection, entityId, documentId);
    const onKeyDown = useContentKeyHandler(
        ref,
        section,
        updateSection,
        insertSection,
        deleteSection,
        ignoreBlurRef,
        editorRef,
        isIsolated,
        true,
        parentFunctions,
        splitSection,
        entityId,
        documentId
    );
    const onMouseUp = useContentMouseUp(ref, ignoreBlurRef, entityId);
    const onDoubleClick = useContentDoubleClick(ref, entityId, layoutIndex);
    const onContextMenu = useContentContextMenu(ref, ignoreBlurRef, entityId, layoutIndex);
    const onPaste = usePasteController({ section, updateSection, insertSection, ref, editorRef });



    return (
        <div
            ref={ref}
            contentEditable={true}
            style={style}
            className="placeholder"
            data-placeholder="List item..."
            data-section-id={section?.id}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            onMouseUp={onMouseUp}
            onDoubleClick={onDoubleClick}
            onContextMenu={onContextMenu}
            onPaste={onPaste}
        />
    );
}
