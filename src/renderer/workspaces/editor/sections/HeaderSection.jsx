import {  useMemo, useRef } from "react";
import { useContentBlur, useContentKeyHandler, useContentMouseUp, useContentDoubleClick, useContentContextMenu, useContentUpdateEffect } from "../utils/hooks";
import { usePasteController } from "../utils/usePasteController";







export function HeaderSection({
    index,
    section,
    updateSection,
    insertSection,
    deleteSection,
    splitSection,
    colors,
    editorRef,
    entityId,
    documentId=null,
    layoutIndex=0
}) {
    const ref = useRef();
    const ignoreBlurRef = useRef(false);
    const restoringRef = useRef(false);

    const style = useMemo(() => {
        let level = section?.level ?? 1;
        let fontSize, fontWeight = 800;
        switch (level) {
            case 1: {
                fontSize = '2em';
                break;
            };
            case 2: {
                fontSize = '1.5em';
                break;
            };
            case 3: {
                fontSize = '1.3em';
                break;
            };
            case 4: {
                fontSize = '1.2em';
                break;
            };
            case 5: {
                fontSize = '1.1em';
                break;
            }
            default: {
                fontSize = '1em';
                break;
            };
        }

        return {
            outline: 'none',
            fontWeight,
            fontSize,
            cursor: 'text'
        }
    }, [colors, section?.level]);

    useContentUpdateEffect(ref, section, updateSection, restoringRef);
    const onBlur = useContentBlur(ref, ignoreBlurRef, section, updateSection, entityId, documentId);
    const onKeyDown = useContentKeyHandler(ref, section, updateSection, insertSection, deleteSection, ignoreBlurRef, editorRef, false, false, null, splitSection, entityId, documentId);
    const onMouseUp = useContentMouseUp(ref, ignoreBlurRef, entityId);
    const onDoubleClick = useContentDoubleClick(ref, entityId, layoutIndex);
    const onContextMenu = useContentContextMenu(ref, ignoreBlurRef, entityId, layoutIndex);
    const onPaste = usePasteController({ section, updateSection, insertSection, ref, editorRef });




    return <div 
        ref={ref}
        contentEditable={true}
        style={style}
        className='placeholder' 
        data-placeholder="Start typing..." 
        data-section-id={section?.id}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        onMouseUp={onMouseUp}
        onDoubleClick={onDoubleClick}
        onPaste={onPaste}
        onContextMenu={onContextMenu}
    />;
};





