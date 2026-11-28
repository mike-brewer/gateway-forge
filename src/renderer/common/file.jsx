import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { createPortal } from "react-dom";
import { Icon, Column, Row, GSpacer } from "./dom";
import { Input } from "./input";
import { updateAllEntityFileReferences, updateAllEntityFolderFileReferences, updateAllRelationFileReferences, updateAllRelationFolderFileReferences } from "../utils/helpers";
import { useMenuStore } from "../stores/useMenuStore";
import { useNotificationStore } from "../stores/useNotificationStore";
import { useImage } from "../utils/hooks/useImage";
import { useFileSelection } from "../sidebars/files/FileSelectionContext";



const IMAGE_KINDS = new Set(["image", "gif"]);
const PREVIEW_DELAY = 400; // ms before showing preview

const PREVIEW_PAD = 8;

function clampToViewport(el, anchorRect) {
  const { innerWidth: vw, innerHeight: vh } = window;
  const { width: w, height: h } = el.getBoundingClientRect();

  // Horizontal: prefer right of the row, fall back to left
  let left = anchorRect.right + PREVIEW_PAD;
  if (left + w > vw - PREVIEW_PAD) {
    left = anchorRect.left - w - PREVIEW_PAD;
  }
  // Final clamp so it never bleeds off-screen
  left = Math.max(PREVIEW_PAD, Math.min(left, vw - w - PREVIEW_PAD));

  // Vertical: center on the row, then clamp
  let top = anchorRect.top + anchorRect.height / 2 - h / 2;
  top = Math.max(PREVIEW_PAD, Math.min(top, vh - h - PREVIEW_PAD));

  return { left, top };
}

const ImagePreviewTooltip = memo(function ImagePreviewTooltip({ relFiles, anchorRect, colors }) {
  const { src, isLoading } = useImage(relFiles);
  const root = document.getElementById("menu-root");
  const ref = useRef(null);
  const [pos, setPos] = useState(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  // Reposition after mount and whenever the image finishes loading (size changes)
  useLayoutEffect(() => {
    if (!ref.current || !anchorRect) return;
    setPos(clampToViewport(ref.current, anchorRect));
  }, [anchorRect, src, imgLoaded]);

  const handleImgLoad = useCallback(() => setImgLoaded(true), []);

  if (!root) return null;

  return createPortal(
    <div
      ref={ref}
      style={{
        position: "fixed",
        left: pos?.left ?? -9999,
        top: pos?.top ?? -9999,
        maxWidth: 220,
        maxHeight: 220,
        background: colors?.bg,
        border: `1px solid ${colors?.border}`,
        borderRadius: 5,
        padding: 4,
        pointerEvents: "none",
        zIndex: 10000,
        boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
        overflow: "hidden",
        // Stay invisible until we've measured and clamped
        opacity: pos ? 1 : 0,
      }}
    >
      {isLoading && (
        <div style={{ padding: 10, color: colors?.text2, fontSize: "0.8em" }}>Loading¦</div>
      )}
      {src && (
        <img
          src={src}
          onLoad={handleImgLoad}
          style={{
            display: "block",
            maxWidth: 212,
            maxHeight: 212,
            borderRadius: 3,
            objectFit: "contain",
          }}
        />
      )}
    </div>,
    root
  );
});

export const FolderRow = memo(function FolderRow({ index = 0,folder, colors, refresh, onFileChanged }) {
    const [hover, setHover] = useState(false);
    const [open, setOpen] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);
    const notify = useNotificationStore(s => s.notify);

    const files = folder?.children?.filter(n => n.type === 'file') || [];
    const subfolders = folder?.children?.filter(n => n.type === 'dir') || [];


    const style = useMemo(() => ({
        cursor: "pointer",
        alignItems: "center",
        height: 22,
        gap: 5,
        background: draggingOver
            ? (colors?.blue ? `${colors.blue}20` : 'rgba(59,130,246,0.12)')
            : (open || hover) ? colors?.bg2 : 'inherit',
        color: (open || hover) ? colors?.text : 'inherit',
        borderRadius: 4,
        overflow: 'hidden',
        transition: 'background 0.15s, color 0.2s, border-color 0.15s, box-shadow 0.15s',
        border: draggingOver
            ? `1px solid ${colors?.blue || '#3b82f6'}`
            : `1px solid ${colors?.bg1}`,
        boxShadow: draggingOver
            ? `0 0 0 1px ${colors?.blue ? `${colors.blue}40` : 'rgba(59,130,246,0.25)'}` 
            : 'none',
    }), [colors, hover, open, draggingOver]);






    const handleUpdateName = useCallback((newName) => {
        setRenaming(false);
        if (newName === folder?.name) return;

        let oldRelFiles = folder?.relFiles;

        window.api.files.rename(folder?.relFiles, newName)
            .then((res) => {
                refresh();
                onFileChanged?.();
                // update the new file name into all entities/relations that reference it
                let newRelFiles = res?.relFiles;
                updateAllEntityFolderFileReferences(oldRelFiles, newRelFiles);
                updateAllRelationFolderFileReferences(oldRelFiles, newRelFiles);
                notify({ type: 'success', message: `Renamed folder to "${newName}"` });
            })
            .catch((err) => {
                console.error(err);
                notify({ type: 'error', message: 'Failed to rename folder' });
            })
    }, [refresh, folder?.relFiles, folder?.name, onFileChanged, notify]);


    const onDragStart = useCallback((e) => {
        e.dataTransfer.setData('application/file-path', folder.relFiles);
        e.dataTransfer.setData('application/file-type', 'dir');
    }, [folder?.relFiles]);

    const onDragOver = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setDraggingOver(true);
    }, []);

    const onDragLeave = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setDraggingOver(false);
    }, []);


    const onDrop = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setDraggingOver(false);

        // --- Handle external OS file drops ---
        const externalFiles = e.dataTransfer?.files;
        if (externalFiles && externalFiles.length > 0) {
            // Check if this is truly an OS drop (no internal drag data)
            const internalPath = e.dataTransfer.getData('application/file-path');
            const internalPaths = e.dataTransfer.getData('application/file-paths');
            if (!internalPath && !internalPaths) {
                const fileArray = Array.from(externalFiles);
                Promise.all(
                    fileArray.map((f) =>
                        f.arrayBuffer().then((buf) => ({
                            name: f.name,
                            bytes: Array.from(new Uint8Array(buf)),
                        }))
                    )
                )
                    .then((filesData) => {
                        return window.api.files.writeDroppedFiles(filesData, folder.relFiles);
                    })
                    .then(() => {
                        refresh();
                        onFileChanged?.();
                        setOpen(true);
                    })
                    .catch((err) => {
                        console.error('[FolderDrop] error:', err);
                        notify({ type: 'error', message: 'Failed to drop files into folder' });
                    });
                return;
            }
        }

        // --- Handle internal file/folder move ---
        // Check for multi-file drop first
        const multiPaths = e.dataTransfer.getData('application/file-paths');
        const pathsToMove = multiPaths ? JSON.parse(multiPaths) : [];

        // Fall back to single file
        if (pathsToMove.length === 0) {
            const single = e.dataTransfer.getData('application/file-path');
            if (single) pathsToMove.push(single);
        }

        if (pathsToMove.length === 0) return;

        // Move all files sequentially
        const moveNext = (idx) => {
            if (idx >= pathsToMove.length) {
                refresh();
                onFileChanged?.();
                return;
            }
            const droppedFilePath = pathsToMove[idx];
            window.api.files.move(droppedFilePath, folder.relFiles)
                .then((res) => {
                    if (res.type === 'file') {
                        updateAllEntityFileReferences(droppedFilePath, res.relFiles);
                        updateAllRelationFileReferences(droppedFilePath, res.relFiles);
                    } else if (res.type === 'dir') {
                        updateAllEntityFolderFileReferences(droppedFilePath, res.relFiles);
                        updateAllRelationFolderFileReferences(droppedFilePath, res.relFiles);
                    }
                    moveNext(idx + 1);
                })
                .catch((err) => {
                    console.error("Error moving file:", err);
                    notify({ type: 'error', message: `Failed to move ${droppedFilePath.split('/').pop()}` });
                    moveNext(idx + 1);
                });
        };
        moveNext(0);
    }, [folder?.relFiles, refresh, onFileChanged, notify]);



    const openMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const onAddSubFolder = () => {
            window.api.files.createFolder(folder.relFiles, "Untitled Folder")
                .then(() => {
                    refresh();
                    onFileChanged?.();
                    notify({ type: 'success', message: 'Folder created' });
                    closeMenu('custom-menu');
                })
                .catch((err) => {
                    console.error("Error creating subfolder:", err);
                    notify({ type: 'error', message: 'Failed to create folder' });
                });
        };

        const options = [];
        options.push({ label: 'Add Folder', icon: 'add_folder', action: onAddSubFolder });
        options.push({ label: 'Rename', icon: 'edit', action: () => { setRenaming(true); closeMenu('custom-menu'); } });
        options.push({ label: 'Delete Folder', icon: 'delete', color: colors?.red, action: (e) => {
            closeMenu('custom-menu');
            openMenu('confirmation-menu', {
                type: 'confirmation-menu',
                position: { x: e.clientX, y: e.clientY },
                label: 'Delete Folder?',
                message: `This will delete "${folder.name}" and all its contents.`,
                onConfirm: async () => {
                    try {
                        await window.api.files.delete(folder.relFiles);
                        refresh();
                        onFileChanged?.();
                        notify({ 
                            type: 'success', 
                            message: `Deleted folder "${folder.name}"` 
                        });
                    } catch (err) {
                        console.error("Error deleting folder:", err);
                        notify({ type: 'error', message: 'Failed to delete folder' });
                    }
                },
            });
        }});

        if (options.length === 0) return;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: false, options }
            ]
        });
    }, [folder, colors, refresh]);
    const setRenamingOn = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setRenaming(true);
    }, []);

    return <motion.div style={{display: 'flex', flexDirection: 'column', flexShrink: 0}} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.15, delay: index * 0.05 }}>
        <Row draggable data-folder-drop style={style} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onClick={() => setOpen(!open)}
                onDragStart={onDragStart} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} onContextMenu={openMenu}>
            <div style={{width: 5, height: '100%', background: folder?.children?.length > 0 && (open ? colors?.bg3 : colors?.bg2)}} />

            <Icon value={draggingOver ? 'add' : 'folder'} size='1.1em' fillOnHover={true} selected={open || hover} color={colors?.blue} hvColor={colors?.blue} />
            {renaming
                ? <Input autoFocus={true} value={folder?.name} onBlur={handleUpdateName} style={{flexGrow: 1, background: 'inherit', border: 'none',}} />
                : <div style={{whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}} onContextMenu={setRenamingOn}>{folder?.name}</div>}

            <GSpacer />
            
            {folder?.children?.length > 0 && <div style={{marginRight: 10, color: open && colors?.text}}>{folder?.children?.length}</div>}
        </Row>


        {open && <Column style={{marginLeft: 15, borderLeft: `1px solid ${colors?.bg1}`, paddingLeft: 10}}>
            {subfolders?.map((subfolder, i) => <FolderRow
                key={subfolder.id}
                index={i}
                folder={subfolder}
                colors={colors}
                refresh={refresh}
                onFileChanged={onFileChanged}
            />)}

            {files?.map((file, i) => <FileRow
                key={file.id}
                index={i}
                file={file}
                colors={colors}
                refresh={refresh}
                onFileChanged={onFileChanged}
            />)}
        </Column>}
        
    
    </motion.div>
})








export const FileRow = memo(function FileRow({ index, file, colors, refresh, onFileChanged }) {
    const [hover, setHover] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [showPreview, setShowPreview] = useState(false);
    const [anchorRect, setAnchorRect] = useState(null);
    const rowRef = useRef(null);
    const previewTimerRef = useRef(null);
    const notify = useNotificationStore((s) => s.notify);
    const fileSelection = useFileSelection();
    const isSelected = fileSelection?.isSelected(file?.relFiles);
    
    const isImage = IMAGE_KINDS.has(file?.kind);

    const handleMouseEnter = useCallback(() => {
        setHover(true);
        if (isImage) {
            previewTimerRef.current = setTimeout(() => {
                const el = rowRef.current;
                if (el) setAnchorRect(el.getBoundingClientRect());
                setShowPreview(true);
            }, PREVIEW_DELAY);
        }
    }, [isImage]);

    const handleMouseLeave = useCallback(() => {
        setHover(false);
        clearTimeout(previewTimerRef.current);
        setShowPreview(false);
    }, []);

    useEffect(() => {
        return () => clearTimeout(previewTimerRef.current);
    }, []);

    const style = useMemo(() => ({
        cursor: "pointer",
        alignItems: "center",
        height: 22,
        gap: 5,
        padding: '0px 5px 0px 10px',
        background: hover ? colors?.bg2 : 'inherit',
        color: (isSelected || hover) ? colors?.text : 'inherit',
        borderRadius: 4,
        overflow: 'hidden',
        transition: 'background 0.2s, color 0.2s',
        flexShrink: 0,
        border: `1px solid ${isSelected ? colors?.bg3 : colors?.bg1}`,
    }), [hover, colors, isSelected]);

    const handleClick = useCallback((e) => {
        fileSelection?.select(file?.relFiles, e);
    }, [file?.relFiles, fileSelection]);

    const onDragStart = useCallback((e) => {
        // Always include single-file data for backward compat
        e.dataTransfer.setData('application/file-path', file.relFiles);
        e.dataTransfer.setData('application/file-type', 'file');
        e.dataTransfer.setData('application/file-kind', file.kind);

        // If this file is selected and there are multiple selected, include all
        const selected = fileSelection?.selectedPaths;
        if (selected && selected.size > 1 && selected.has(file.relFiles)) {
            e.dataTransfer.setData('application/file-paths', JSON.stringify(Array.from(selected)));
        }
    }, [file?.relFiles, file?.kind, fileSelection]);



    const handleUpdateName = useCallback((newName) => {
        setRenaming(false);
        if (newName === file?.name) return;

        let oldRelFiles = file?.relFiles;

        window.api.files.rename(file?.relFiles, newName)
            .then((res) => {
                refresh();
                onFileChanged?.();
                let newRelFiles = res?.relFiles;
                updateAllEntityFileReferences(oldRelFiles, newRelFiles);
                updateAllRelationFileReferences(oldRelFiles, newRelFiles);
                notify({ type: 'success', message: `Renamed file to "${newName}"` });
            })
            .catch((err) => {
                console.error(err);
                notify({ type: 'error', message: 'Failed to rename file' });
            })
    }, [refresh, file?.relFiles, file?.name, onFileChanged, notify]);


    const setRenamingOn = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setRenaming(true);
    }, []);

    const openFileMenu = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const menuOptions = [];

        // Rename option
        menuOptions.push({
                label: 'Rename',
                icon: 'edit',
                action: () => {
                    setRenaming(true);
                    closeMenu('custom-menu');
                },
            });

        menuOptions.push({
            label: 'Delete File',
            icon: 'delete',
            color: colors?.red,
            action: (e) => {
                closeMenu('custom-menu');
                openMenu('confirmation-menu', {
                    type: 'confirmation-menu',
                    position: { x: e.clientX, y: e.clientY },
                    label: 'Delete File?',
                    message: `This will delete "${file.name}".`,
                    onConfirm: async () => {
                        try {
                            await window.api.files.delete(file.relFiles);
                            refresh();
                            onFileChanged?.();
                            notify({ 
                                type: 'success', 
                                message: `Deleted file "${file.name}"` 
                            });
                        } catch (err) {
                            console.error("Error deleting file:", err);
                            notify({ type: 'error', message: 'Failed to delete file' });
                        }
                    },
                });
            }
        });

        if (menuOptions.length === 0) return;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: false, options: menuOptions }
            ]
        });
    }, [file, colors, refresh, onFileChanged]);


    return <motion.div style={{display: 'flex', flexDirection: 'column'}} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.15, delay: index * 0.05 }}>
        <Row ref={rowRef} draggable style={style} onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}
            onDragStart={onDragStart} onContextMenu={openFileMenu} onClick={handleClick}
            data-file-path={file?.relFiles} >

            <Icon value={hover ? 'move' : file?.kind} size='1.1em' />
            {renaming
                ? <Input autoFocus={true} value={file?.name} onBlur={handleUpdateName} style={{flexGrow: 1, tesborder: 'none'}} blurOnEnter={true} />
                : <div style={{whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}} onContextMenu={setRenamingOn}>{file?.name}</div>}
            <GSpacer />
        </Row>
        {showPreview && anchorRect && (
            <ImagePreviewTooltip relFiles={file?.relFiles} anchorRect={anchorRect} colors={colors} />
        )}
    </motion.div>
})