import { memo, useCallback, useState } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { ParagraphSection } from "./sections/ParagraphSection";
import { useMenuStore } from "../../stores/useMenuStore";
import { DividerSection } from "./sections/DividerSection";
import { HeaderSection } from "./sections/HeaderSection";
import { ListSection } from "./sections/ListSection";
import { TableSection } from "./sections/TableSection";
import { ID } from "../../utils/helpers";
import { buildSectionStyle } from "./utils/helpers";
import { GraphSection } from "./sections/GraphSection";
import { ImageSection } from "./sections/ImageSection";
import { VideoSection } from "./sections/VideoSection";
import { AudioSection } from "./sections/AudioSection";
import { WebEmbedSection } from "./sections/WebEmbedSection";




export const EditorSections = ({ 
    doc, 
    index, 
    insertSection, 
    updateSection, 
    deleteSection,
    splitSection,
    moveSection,
    colors,
    editorRef,
    activeSectionId,
    selectedSectionIds,
    onSectionClick,
    entityId,
    layoutIndex
}) => {
    return doc?.sections?.map((section, sIndex) => {
        return <EditorSection
            key={section?.id}
            section={section}
            index={sIndex}
            documentId={doc?.id}
            allSections={doc?.sections}
            updateSection={updateSection}
            insertSection={insertSection}
            deleteSection={deleteSection}
            splitSection={splitSection}
            moveSection={moveSection}
            colors={colors}
            editorRef={editorRef}
            isActive={section?.id === activeSectionId}
            isSelected={selectedSectionIds?.has(section?.id)}
            selectedSectionIds={selectedSectionIds}
            onSectionClick={onSectionClick}
            entityId={entityId}
            layoutIndex={layoutIndex}
        />
    })
};





export const EditorSection = memo(function EditorSection({ section, index, documentId, allSections, moveSection, insertSection, updateSection, deleteSection, splitSection, colors, editorRef, isActive, isSelected, selectedSectionIds, onSectionClick, entityId, layoutIndex }) {
    const [hover, setHover] = useState(false);
    const [dropPos, setDropPos] = useState(null); // "before" | "after" | null

    const props = { section, index, insertSection, updateSection, deleteSection, splitSection, colors, editorRef, entityId, documentId, layoutIndex };

    const handleMouseDown = useCallback((e) => {
        // Prevent contentEditable from stealing focus on shift+click for multi-section select,
        // but allow normal shift+click text selection within the active section
        if (e.shiftKey && !isActive) {
            e.preventDefault();
        }
    }, [isActive]);

    const handleClick = useCallback((e) => {
        // Only handle shift-clicks at this level; normal clicks are handled by focusin
        if (e.shiftKey && !isActive) {
            e.preventDefault();
            onSectionClick?.(section?.id, e);
        }
    }, [section?.id, onSectionClick, isActive]);


    const openSectionOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        e.stopPropagation();
        // Resolve full section objects for all selected IDs so the menu can copy them
        const selectedSections = selectedSectionIds?.size > 1
            ? allSections?.filter(s => selectedSectionIds.has(s.id)) ?? []
            : null;
        openMenu('doc-section-options-menu', {
            type: 'doc-section-options-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            anchorRect: e.currentTarget.getBoundingClientRect(),
            section: section,
            documentId,
            insertSection,
            updateSection,
            deleteSection,
            selectedSectionIds: selectedSections ? selectedSectionIds : null,
            selectedSections,
        });
    }, [section, allSections, insertSection, updateSection, deleteSection, selectedSectionIds]);


    const onDragStart = useCallback((e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", section.id);

        // optional: helps some browsers
        try { e.dataTransfer.setData("application/x-section-id", section.id); } catch {}
    }, [section.id]);

    const onDragEnd = useCallback(() => {
        setDropPos(null);
    }, []);

    // ---- Drop: entire row is the drop target ----
    const onDragOver = useCallback((e) => {
        // Only react to section reorder drags, not entity sidebar drags
        if (!e.dataTransfer.types.includes('application/x-section-id')) return;
        // must preventDefault() or drop won't fire
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";

        // decide before/after based on cursor position
        const rect = e.currentTarget.getBoundingClientRect();
        const y = e.clientY;
        const mid = rect.top + rect.height / 2;
        const pos = y < mid ? "before" : "after";
        if (pos !== dropPos) setDropPos(pos);
    }, [dropPos]);

    const onDragLeave = useCallback((e) => {
        // If leaving the row entirely, clear indicator
        // (relatedTarget can be null depending on browser)
        setDropPos(null);
    }, []);


    const onDrop = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();

        let filePath = e.dataTransfer.getData('application/file-path');
        if (filePath) {
            updateSection(section.id, { srcPath: filePath });
            setDropPos(null);
            return;
        };

        const dragId =
            e.dataTransfer.getData("application/x-section-id") ||
            e.dataTransfer.getData("text/plain");

        if (!dragId) {
            setDropPos(null);
            return;
        }

        // ignore dropping onto itself
        if (dragId === section.id) {
            setDropPos(null);
            return;
        }

        moveSection?.(dragId, section.id, dropPos || "before");
        setDropPos(null);
    }, [moveSection, section.id, dropPos]);


    const indicatorStyle =
        dropPos === "before"
            ? { borderTop: `2px dashed ${colors?.text_dark}`, background: colors?.bg1 }
            : dropPos === "after"
                ? { borderBottom: `2px dashed ${colors?.text_dark}`, background: colors?.bg1 }
                : null;


    const addRowToTable = useCallback(() => {
        let rows = section?.rows || [];
        let newRow = { id: `row-${ID()}`, cells: [] };
        rows.push(newRow);
        updateSection(section.id, { rows });
    }, [section.id, updateSection, section?.rows]);

    const addColumnToTable = useCallback(() => {
        let columns = section?.columns || [];
        let newColumn = { id: `col-${ID()}` };
        columns.push(newColumn);
        updateSection(section.id, { columns });
     }, [section.id, updateSection, section?.columns]);






    const indentMargin = (section?.indent ?? 0) * 24;
    const sectionComputedStyle = buildSectionStyle(section?.style, colors);

    return <Row data-editor-section-id={section?.id} style={{ 
            flexShrink: 0, 
            width: '90%', 
            maxWidth: 800, 
            margin: '0px auto', 
            gap: 5, 
            overflow: 'hidden',
            borderLeft: isSelected 
                ? `2px solid ${colors?.blue || '#4a9eff'}` 
                : isActive 
                    ? `2px solid ${colors?.blue || '#4a9eff'}` 
                    : `2px solid transparent`,
            paddingLeft: 4,
            transition: 'border-color 0.15s, background 0.15s',
            ...indicatorStyle
        }} 
            onMouseDown={handleMouseDown}
            onClick={handleClick}
            onMouseEnter={() => setHover(true)} 
            onMouseLeave={() => setHover(false)}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}>

        {/* <div style={{height: '100%', width: 3, background: colors?.bg3, flexShrink: 0}} /> */}
        
        <Column>
            <Icon draggable={true} value="move" size='1.2em' color={colors?.bg} selected={hover} style={{cursor: 'grab'}} 
                onDragStart={onDragStart} onDragEnd={onDragEnd} />
        </Column>

        <Column style={{flexGrow: 1, overflow: 'hidden', textAlign: section?.align || 'left', marginLeft: indentMargin ? `${indentMargin}px` : 'auto', ...sectionComputedStyle}}>
            {section.type === 'header' && <HeaderSection {...props} />}
            {section.type === 'paragraph' && <ParagraphSection {...props} />}
            {section.type === 'list' && <ListSection {...props} />}

            {section.type === 'table' && !section?.viewAsGraph && <TableSection {...props} />}
            {section.type === 'table' && section?.viewAsGraph && <GraphSection {...props} />}

            {section.type === 'image' && <ImageSection {...props} />}
            {section.type === 'video' && <VideoSection {...props} />}
            {section.type === 'audio' && <AudioSection {...props} />}
            {section.type === 'web_embed' && <WebEmbedSection {...props} />}

            {section.type === 'divider' && <DividerSection {...props} />}
        </Column>

        <Column>
            <Icon value='options' size='1.3em' onClick={openSectionOptions} color={colors?.bg} selected={hover} />
            {hover && section?.type === 'table' && !section?.viewAsGraph && <Column>
                <Icon value='add_column' size='1.2em'  onClick={addColumnToTable} color={colors?.bg} selected={hover} />
                <Icon value='add_row' size='1.2em'  onClick={addRowToTable} color={colors?.bg} selected={hover} />
            </Column>}
        </Column>
    </Row>
});