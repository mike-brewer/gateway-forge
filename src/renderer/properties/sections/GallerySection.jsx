import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { SectionWrapper } from "./SectionWrapper";
import { useImage } from "../../utils/hooks/useImage";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { ID } from "../../utils/helpers";
import { useMenuStore } from "../../stores/useMenuStore";
import { createPortal } from "react-dom";



const IMAGE_KINDS = new Set(["image", "gif"]);


export const GallerySection = memo(function GallerySection({ section, colors, deleteSection, updateSection, onReorder }) {

    const items = useMemo(() => section?.items || [], [section?.items]);
    const notify = useNotificationStore((s) => s.notify);

    const [draggingOver, setDraggingOver] = useState(false);
    const [viewerIndex, setViewerIndex] = useState(null);


    const addItem = useCallback((relFiles) => {
        const newItem = {
            id: `gallery-${ID()}`,
            srcPath: relFiles,
        };
        const next = [...(section?.items || []), newItem];
        updateSection(section?.id, { items: next });
    }, [updateSection, section]);

    const addItems = useCallback((paths) => {
        const existing = new Set((section?.items || []).map(i => i.srcPath));
        const newItems = paths
            .filter(p => p && !existing.has(p))
            .map(p => ({ id: `gallery-${ID()}`, srcPath: p }));
        if (!newItems.length) return;
        const next = [...(section?.items || []), ...newItems];
        updateSection(section?.id, { items: next });
        notify({ type: 'success', message: `Added ${newItems.length} image${newItems.length > 1 ? 's' : ''} to gallery` });
    }, [updateSection, section, notify]);

    const removeItem = useCallback((itemId) => {
        const next = (section?.items || []).filter(i => i?.id !== itemId);
        updateSection(section?.id, { items: next });
        notify({ type: 'success', message: 'Removed image from gallery' });
    }, [updateSection, section, notify]);


    const handleDragOver = useCallback((e) => {
        e.preventDefault();
        setDraggingOver(true);
    }, []);

    const handleDragLeave = useCallback(() => {
        setDraggingOver(false);
    }, []);


    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDraggingOver(false);

        // Check for multi-file drop
        const multiPaths = e.dataTransfer.getData('application/file-paths');
        if (multiPaths) {
            try {
                const paths = JSON.parse(multiPaths);
                if (Array.isArray(paths) && paths.length > 0) {
                    addItems(paths);
                    return;
                }
            } catch {}
        }

        // Single file fallback
        const relFiles = e.dataTransfer.getData('application/file-path');
        const fileKind = e.dataTransfer.getData('application/file-kind');

        if (!relFiles) return;
        if (fileKind && !IMAGE_KINDS.has(fileKind)) return;

        // Avoid duplicates
        const existing = (section?.items || []).map(i => i.srcPath);
        if (existing.includes(relFiles)) return;

        addItem(relFiles);
        notify({ type: 'success', message: 'Added image to gallery' });
    }, [addItem, addItems, section]);


    const openViewer = useCallback((index) => {
        setViewerIndex(index);
    }, []);

    const closeViewer = useCallback(() => {
        setViewerIndex(null);
    }, []);


    return <SectionWrapper section={section} colors={colors} deleteSection={deleteSection} updateSection={updateSection} onReorder={onReorder}>
        <Column
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            style={{ padding: 5, gap: 4, minHeight: 40, maxHeight: 300, overflowY: 'auto', scrollbarWidth: 'thin' }}>

            {items.length === 0 && (
                <Row style={{
                    justifyContent: 'center', padding: 10, borderRadius: 5,
                    border: `2px dashed ${draggingOver ? colors?.text_dark : colors?.bg3}`,
                    color: colors?.text_dark, fontSize: '0.85em',
                    background: draggingOver ? colors?.bg2 : 'transparent',
                    transition: 'background 0.15s, border-color 0.15s',
                }}>
                    Drop images here
                </Row>
            )}

            {items.length > 0 && (
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(70px, 1fr))',
                    gap: 4,
                    borderRadius: 4,
                    border: draggingOver ? `2px dashed ${colors?.text_dark}` : '2px dashed transparent',
                    padding: draggingOver ? 2 : 2,
                    background: draggingOver ? colors?.bg2 : 'transparent',
                    transition: 'background 0.15s, border-color 0.15s',
                }}>
                    {items.map((item, index) => (
                        <GalleryThumbnail
                            key={item.id}
                            item={item}
                            index={index}
                            colors={colors}
                            onView={openViewer}
                            onRemove={removeItem}
                        />
                    ))}
                </div>
            )}
        </Column>

        {viewerIndex != null && (
            <GalleryViewer
                items={items}
                initialIndex={viewerIndex}
                colors={colors}
                onClose={closeViewer}
            />
        )}
    </SectionWrapper>
});




const GalleryThumbnail = memo(function GalleryThumbnail({ item, index, colors, onView, onRemove }) {
    const { src, isLoading } = useImage(item?.srcPath);

    const handleContextMenu = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{
                options: [
                    { label: 'Remove from Gallery', icon: 'delete', color: colors?.red, action: () => {
                        onRemove(item?.id);
                        closeMenu('custom-menu');
                    }},
                ]
            }]
        });
    }, [item?.id, onRemove, colors]);

    return (
        <div
            onClick={() => onView(index)}
            onContextMenu={handleContextMenu}
            style={{
                aspectRatio: '1',
                borderRadius: 4,
                overflow: 'hidden',
                cursor: 'pointer',
                background: colors?.bg2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
            }}
        >
            {src ? (
                <img
                    src={src}
                    draggable={false}
                    style={{
                        width: '100%', height: '100%',
                        objectFit: 'cover',
                    }}
                />
            ) : (
                <Icon value="image" size="1.2em" style={{ opacity: 0.3 }} />
            )}
        </div>
    );
});




const GalleryViewer = memo(function GalleryViewer({ items, initialIndex, colors, onClose }) {
    const [index, setIndex] = useState(initialIndex);
    const item = items[index];
    const { src } = useImage(item?.srcPath);

    const hasPrev = index > 0;
    const hasNext = index < items.length - 1;

    const prev = useCallback(() => setIndex(i => Math.max(0, i - 1)), []);
    const next = useCallback(() => setIndex(i => Math.min(items.length - 1, i + 1)), []);

    // Keyboard navigation
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') prev();
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, prev, next]);

    const root = document.getElementById('menu-root');
    if (!root) return null;

    return createPortal(
        <div
            onClick={onClose}
            style={{
                position: 'fixed', inset: 0,
                background: 'rgba(0,0,0,0.85)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                zIndex: 10000,
            }}
        >
            {/* Prev arrow */}
            {hasPrev && (
                <div
                    onClick={(e) => { e.stopPropagation(); prev(); }}
                    style={{
                        position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)',
                        cursor: 'pointer', fontSize: '2em', color: '#fff', opacity: 0.7,
                        userSelect: 'none', padding: '8px 12px', borderRadius: 6,
                        background: 'rgba(255,255,255,0.08)',
                    }}
                >
                    <Icon value="left" size="1.5em" />
                </div>
            )}

            {/* Image */}
            <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: '85vw', maxHeight: '85vh' }}>
                {src ? (
                    <img
                        src={src}
                        draggable={false}
                        style={{
                            maxWidth: '85vw', maxHeight: '85vh',
                            objectFit: 'contain',
                            borderRadius: 6,
                            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                        }}
                    />
                ) : (
                    <div style={{ color: '#888', fontSize: '1.2em', padding: 40 }}>Loading...</div>
                )}
            </div>

            {/* Next arrow */}
            {hasNext && (
                <div
                    onClick={(e) => { e.stopPropagation(); next(); }}
                    style={{
                        position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)',
                        cursor: 'pointer', fontSize: '2em', color: '#fff', opacity: 0.7,
                        userSelect: 'none', padding: '8px 12px', borderRadius: 6,
                        background: 'rgba(255,255,255,0.08)',
                    }}
                >
                    <Icon value="right" size="1.5em" />
                </div>
            )}

            {/* Close button */}
            <div
                onClick={onClose}
                style={{
                    position: 'absolute', top: 16, right: 16,
                    cursor: 'pointer', color: '#fff', opacity: 0.7,
                    padding: '4px 8px', borderRadius: 6,
                    background: 'rgba(255,255,255,0.08)',
                }}
            >
                <Icon value="close" size="1.4em" />
            </div>

            {/* Counter */}
            <div style={{
                position: 'absolute', bottom: 20,
                color: '#aaa', fontSize: '0.9em',
                userSelect: 'none',
            }}>
                {index + 1} / {items.length}
            </div>
        </div>,
        root
    );
});