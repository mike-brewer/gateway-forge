import { useMemo, useRef } from "react";
import { useContentBlur, useContentKeyHandler, useContentMouseUp, useContentDoubleClick, useContentContextMenu, useContentUpdateEffect } from "../utils/hooks";
import { usePasteController } from "../utils/usePasteController";







export function ParagraphSection({
    index,
    section,
    updateSection,
    insertSection,
    deleteSection,
    splitSection,
    colors,
    editorRef,
    isIsolated=false,
    padding=null,
    fontSize=null,
    entityId=null,
    documentId=null,
    layoutIndex=0
}) {
    const ref = useRef();
    const ignoreBlurRef = useRef(false);
    const restoringRef = useRef(false);


    const style = useMemo(() => {
        // TODO: check for section?.indent level and apply marginLeft accordingly 

        return {
            outline: 'none',
            padding,
            fontSize,
            cursor: 'text'
        }
    }, [colors, padding, fontSize]);

    useContentUpdateEffect(ref, section, updateSection, restoringRef, isIsolated);
    const onBlur = useContentBlur(ref, ignoreBlurRef, section, updateSection, entityId, documentId);
    const onKeyDown = useContentKeyHandler(ref, section, updateSection, insertSection, deleteSection, ignoreBlurRef, editorRef, isIsolated, false, null, splitSection, entityId, documentId);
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
        spellCheck={false}
    />;
};





