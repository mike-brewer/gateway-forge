import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { Column, Row, Icon, GSpacer } from '../../common/dom';
import { Input } from '../../common/input';
import { FolderRow, FileRow } from '../../common/file';
import { FilesCollection } from './FilesCollection';
import { useStateStore } from '../../stores/useStateStore';
import { FileSelectionProvider, useFileSelection } from './FileSelectionContext';

/** Flatten files + folders tree into ordered list of relFiles paths (files only) */
function flattenFilePaths(tree) {
  const out = [];
  if (!tree) return out;
  for (const node of tree) {
    if (node.type === 'file') out.push(node.relFiles);
    else if (node.type === 'dir' && node.children) out.push(...flattenFilePaths(node.children));
  }
  return out;
}

function FilesSidebar({ colors }) {
  return (
    <FileSelectionProvider>
      <FilesSidebarInner colors={colors} />
    </FileSelectionProvider>
  );
}

/* â”€â”€ Drag-select (rubber band) hook for files â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */

function useFileDragSelect(containerRef, colors, fileSelection) {
    const [selectionBox, setSelectionBox] = useState(null);
    const dragStartRef = useRef(null);
    const didDragSelectRef = useRef(false);
    const rafRef = useRef(null);
    const lastSelectedRef = useRef('');
    const pendingMouseRef = useRef(null);
    const selectedPathsRef = useRef([]);

    const selectionBorderColor = useMemo(() => colors?.bg3 || '#3b82f6', [colors?.bg3]);
    const defaultBorderColor = useMemo(() => colors?.bg1 || 'transparent', [colors?.bg1]);

    const onMouseDown = useCallback((e) => {
        if (e.button !== 0) return;
        // Don't start drag-select when clicking on a file row
        if (e.target.closest('[data-file-path]')) return;

        const container = containerRef.current;
        if (!container) return;

        const rect = container.getBoundingClientRect();
        dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            rectTop: rect.top,
            rectLeft: rect.left,
            scrollTop: container.scrollTop,
        };
        didDragSelectRef.current = false;
        lastSelectedRef.current = '';
        selectedPathsRef.current = [];
    }, []);

    useEffect(() => {
        const tick = () => {
            const mouse = pendingMouseRef.current;
            if (!mouse) { rafRef.current = requestAnimationFrame(tick); return; }
            pendingMouseRef.current = null;

            const start = dragStartRef.current;
            if (!start) { rafRef.current = requestAnimationFrame(tick); return; }

            const container = containerRef.current;
            if (!container) { rafRef.current = requestAnimationFrame(tick); return; }

            const rect = container.getBoundingClientRect();
            const scrollTop = container.scrollTop;

            const startX   = start.x - rect.left;
            const startY   = start.y - start.rectTop + start.scrollTop;
            const currentX = mouse.clientX - rect.left;
            const currentY = mouse.clientY - rect.top + scrollTop;

            const box = {
                left:   Math.min(startX, currentX),
                top:    Math.min(startY, currentY),
                width:  Math.abs(currentX - startX),
                height: Math.abs(currentY - startY),
            };
            setSelectionBox(box);

            // Hit-test file rows
            const boxRight  = box.left + box.width;
            const boxBottom = box.top + box.height;
            const fileElements = container.querySelectorAll('[data-file-path]');
            const selectedPaths = [];

            fileElements.forEach((el) => {
                const elRect  = el.getBoundingClientRect();
                const elTop   = elRect.top - rect.top + scrollTop;
                const elBot   = elTop + elRect.height;
                const elLeft  = elRect.left - rect.left;
                const elRight = elLeft + elRect.width;

                if (box.left < elRight && boxRight > elLeft && box.top < elBot && boxBottom > elTop) {
                    selectedPaths.push(el.dataset.filePath);
                }
            });

            const key = selectedPaths.join(',');
            if (key !== lastSelectedRef.current) {
                lastSelectedRef.current = key;
                selectedPathsRef.current = selectedPaths;

                // Direct DOM style updates for performance
                const selectedSet = new Set(selectedPaths);
                fileElements.forEach((el) => {
                    const p = el.dataset.filePath;
                    el.style.border = selectedSet.has(p)
                        ? `1px solid ${selectionBorderColor}`
                        : `1px solid ${defaultBorderColor}`;
                });
            }

            rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);

        const onMouseMove = (e) => {
            const start = dragStartRef.current;
            if (!start) return;
            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
            didDragSelectRef.current = true;
            pendingMouseRef.current = { clientX: e.clientX, clientY: e.clientY };
        };

        const onMouseUp = () => {
            if (!dragStartRef.current) return;

            if (selectedPathsRef.current.length > 0 && fileSelection) {
                // Commit to context: build a new Set
                const next = new Set(selectedPathsRef.current);
                fileSelection.setSelectedPaths?.(next);
            }

            // Reset direct DOM styles
            const container = containerRef.current;
            if (container) {
                container.querySelectorAll('[data-file-path]').forEach((el) => {
                    el.style.border = `1px solid ${defaultBorderColor}`;
                });
            }

            dragStartRef.current = null;
            pendingMouseRef.current = null;
            selectedPathsRef.current = [];
            setSelectionBox(null);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        return () => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            cancelAnimationFrame(rafRef.current);
        };
    }, [selectionBorderColor, defaultBorderColor, fileSelection]);

    return { selectionBox, onMouseDown, didDragSelectRef };
}


function FilesSidebarInner({ colors }) {
  const [searchString, setSearchString] = useState("");
  const fileSidebarView = useStateStore((s) => s.state?.ui?.fileSidebarView || null);
  const filesHintDismissed = useStateStore((s) => s.state?.ui?.filesHintDismissed || false);
  const updateUI = useStateStore((s) => s.updateUI);
  
  const [files, setFiles] = useState([]);
  const [folders, setFolders] = useState([]);
  const fileSelection = useFileSelection();
  const containerRef = useRef(null);
  const { selectionBox, onMouseDown: onDragSelectMouseDown, didDragSelectRef } = useFileDragSelect(containerRef, colors, fileSelection);

  const refreshFiles = useCallback(() => {
    window.api.files.tree()
      .then((res) => {
        setFiles(res?.tree?.filter(n => n.type === 'file'));
        setFolders(res?.tree?.filter(n => n.type === 'dir'));
        // Update ordered paths for shift-click range selection
        fileSelection?.setOrderedPaths(flattenFilePaths(res?.tree || []));
      })
      .catch((err) => {
        console.error(err);
      })
  }, [setFiles, setFolders, fileSelection]);

  useEffect(() => {
    refreshFiles();
  }, [refreshFiles]);

  const createNewFolderInRoot = useCallback(() => {
    window.api.files.createFolder("", "Untitled Folder")
      .then(() => {
        refreshFiles();
      })
      .catch((err) => {
        console.error("Error creating folder:", err);
      });
    
  }, [refreshFiles]);

  const fileChanged = useCallback(() => {
    // Refresh files when file operations occur
    refreshFiles();
  }, [refreshFiles]);

  // --- Drag & drop external files from OS into the sidebar ---
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOverCapture = useCallback((e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    // If hovering over a folder drop target, suppress the container highlight
    const overFolder = e.target.closest?.('[data-folder-drop]');
    setIsDragOver(!overFolder);
  }, []);

  const handleDragLeave = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    // Only clear if we actually left the container (not just entered a child)
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragOver(false);
    }
  }, []);

  // Always clear drag state when any drag operation ends (handles drops on children that stopPropagation)
  useEffect(() => {
    const clearDrag = () => setIsDragOver(false);
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    return () => {
      window.removeEventListener('dragend', clearDrag);
      window.removeEventListener('drop', clearDrag);
    };
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const droppedFiles = e.dataTransfer?.files;
    console.log('[FilesDrop] drop event fired, files:', droppedFiles?.length);
    if (!droppedFiles || droppedFiles.length === 0) { console.warn('[FilesDrop] No files in dataTransfer'); return; }

    // Read each dropped file as an ArrayBuffer and send bytes + name to main process
    const fileArray = Array.from(droppedFiles);
    console.log('[FilesDrop] Reading', fileArray.length, 'file(s)...');

    Promise.all(
      fileArray.map((f) =>
        f.arrayBuffer().then((buf) => ({
          name: f.name,
          bytes: Array.from(new Uint8Array(buf)),
        }))
      )
    )
      .then((filesData) => {
        console.log('[FilesDrop] Sending', filesData.length, 'file(s) to main process');
        return window.api.files.writeDroppedFiles(filesData, "");
      })
      .then((res) => {
        console.log('[FilesDrop] writeDroppedFiles result:', JSON.stringify(res));
        fileChanged();
      })
      .catch((err) => {
        console.error('[FilesDrop] error:', err);
      });
  }, [fileChanged]);

  // Filter files based on search
  const filteredFiles = searchString 
    ? files?.filter(f => f.name?.toLowerCase().includes(searchString.toLowerCase()))
    : files;
    
  const filteredFolders = searchString 
    ? folders?.filter(f => f.name?.toLowerCase().includes(searchString.toLowerCase()))
    : folders;

  return <Column style={{flexGrow: 1, overflow: 'hidden'}}>
    <Column style={{borderTop: `2px solid ${colors?.bg}`, borderBottom: `2px solid ${colors?.bg}`, overflow: 'hidden', background: colors?.bg2, flexShrink: 0}}>

      <Row style={{flexShrink: 0, alignItems: 'center'}}>
        <Icon value='search' size='1.2em' hvBg={colors?.bg3} style={{padding: 5}} onClick={() => updateUI({ fileSidebarView: fileSidebarView === 'search' ? null : 'search' })} 
          selected={fileSidebarView === 'search'} />
        <Icon value='add_folder' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`, borderRight: `2px solid ${colors?.bg}`}} 
          onClick={createNewFolderInRoot} />
        
        

        <GSpacer />
      </Row>

      {fileSidebarView === 'search' && <Row style={{flexShrink: 0, borderTop: `2px solid ${colors?.bg}`, background: colors?.bg3}}>
        <Input placeholder='Search files...' value={searchString} onChange={(e) => setSearchString(e.target.value)} 
          style={{background: 'inherit', flexGrow: 1, border: 'none', borderRadius: 0, padding: 10}} />
      </Row>}

    </Column>

    <Column ref={containerRef} style={{overflow: 'auto', flexGrow: 1, padding: 10, gap: 2, position: 'relative',
        outline: isDragOver ? `2px dashed ${colors?.blue || '#3b82f6'}` : 'none',
        outlineOffset: '-2px',
        background: isDragOver ? (colors?.blue ? `${colors.blue}10` : 'rgba(59,130,246,0.06)') : undefined,
      }}
      onMouseDown={onDragSelectMouseDown}
      onDragOverCapture={handleDragOverCapture}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={(e) => {
        if (didDragSelectRef.current) { didDragSelectRef.current = false; return; }
        if (!e.target.closest('[data-file-path]')) fileSelection?.clearSelection();
      }}>

      {/* Drag-over drop hint — non-obstructive bottom bar so folders remain visible */}
      {false && isDragOver && (
        <div style={{
          position: 'sticky', bottom: 0, left: 0, right: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          pointerEvents: 'none', zIndex: 20,
          padding: '8px 10px',
          background: colors?.blue ? `${colors.blue}20` : 'rgba(59,130,246,0.12)',
          borderTop: `1px solid ${colors?.blue || '#3b82f6'}`,
          backdropFilter: 'blur(6px)',
        }}>
          <Icon value='upload_file' size='1.1em' color={colors?.blue || '#3b82f6'} />
          <div style={{
            color: colors?.text || '#fff',
            fontSize: '0.82em', fontWeight: 500,
          }}>
            Drop here to add to root &nbsp;·&nbsp; or drop on a folder
          </div>
        </div>
      )}

      {/* Rubber-band selection overlay */}
      {selectionBox && (
        <div style={{
          position: 'absolute',
          left: selectionBox.left,
          top: selectionBox.top,
          width: selectionBox.width,
          height: selectionBox.height,
          background: colors?.blue ? `${colors.blue}20` : 'rgba(59,130,246,0.12)',
          border: `1px solid ${colors?.blue || '#3b82f6'}`,
          borderRadius: 2,
          pointerEvents: 'none',
          zIndex: 10,
        }} />
      )}

      {/* Dismissible info banner */}
      {!filesHintDismissed && (filteredFiles?.length > 0 || filteredFolders?.length > 0) && (
        <motion.div
          initial={{opacity: 0, y: -6}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.25}}
          style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 6,
            background: colors?.blue ? `${colors.blue}12` : 'rgba(59,130,246,0.07)',
            border: `1px solid ${colors?.blue ? `${colors.blue}30` : 'rgba(59,130,246,0.18)'}`,
            marginBottom: 6, flexShrink: 0,
          }}>
          <Icon value='lightbulb' size='1.1em' color={colors?.blue} style={{flexShrink: 0}} />
          <div style={{color: colors?.text2, fontSize: '0.8em', flexGrow: 1, lineHeight: 1.4}}>
            <b style={{color: colors?.text}}>Tip:</b> Drag files from here into image, audio, or other slots in your workspaces
          </div>
          <Icon value='close' size='0.9em' hvBg={colors?.bg2} style={{padding: 2, flexShrink: 0, cursor: 'pointer', borderRadius: 3}}
            onClick={() => updateUI({ filesHintDismissed: true })} />
        </motion.div>
      )}

      {filteredFolders?.map((folder, i) => 
        <FolderRow key={folder.relFiles} index={i} folder={folder} colors={colors} refresh={refreshFiles} onFileChanged={fileChanged}
        />
      )}
      {filteredFiles?.map((file, i) => 
        <FileRow key={file.relFiles} index={(filteredFolders?.length ?? 0) + i} file={file} colors={colors} refresh={refreshFiles} onFileChanged={fileChanged}
        />
      )}
      
      {fileSidebarView !== 'collection' && 
        filteredFiles?.length === 0 && filteredFolders?.length === 0 && (
        searchString
          ? <div style={{color: colors?.text2, fontSize: '0.9em', textAlign: 'center', padding: '20px 0'}}>
              No files match your search
            </div>
          : <Column style={{alignItems: 'center', padding: '20px 8px', gap: 0, color: colors?.text2}}>
              {/* Header area */}
              <motion.div
                initial={{opacity: 0, scale: 0.8}} animate={{opacity: 1, scale: 1}}
                transition={{duration: 0.35, ease: 'easeOut'}}
                style={{
                  width: 48, height: 48, borderRadius: '50%',
                  background: colors?.blue ? `${colors.blue}18` : 'rgba(59,130,246,0.09)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  marginBottom: 10,
                }}>
                <Icon value='file' size='1.5em' color={colors?.red} />
              </motion.div>
              <motion.div
                initial={{opacity: 0, y: 6}} animate={{opacity: 1, y: 0}}
                transition={{duration: 0.3, delay: 0.1}}
                style={{fontSize: '0.95em', fontWeight: 600, color: colors?.text, marginBottom: 4}}>
                Project Files
              </motion.div>
              <motion.div
                initial={{opacity: 0}} animate={{opacity: 1}}
                transition={{duration: 0.3, delay: 0.2}}
                style={{fontSize: '0.78em', lineHeight: 1.5, textAlign: 'center', marginBottom: 14, padding: '0 4px', color: colors?.text2}}>
                All files must be in your project's <b style={{color: colors?.text}}>files</b> folder. This sidebar lets you view and manage them.
              </motion.div>

              

              {/* Bottom hint */}
              <motion.div
                initial={{opacity: 0}} animate={{opacity: 1}}
                transition={{duration: 0.3, delay: 0.6}}
                style={{
                  marginTop: 10, padding: '8px 10px', borderRadius: 6, width: '100%',
                  border: `1px dashed ${colors?.bg3 || 'rgba(255,255,255,0.1)'}`,
                  textAlign: 'center', fontSize: '0.76em', color: colors?.text2, lineHeight: 1.4,
                }}>
                <Icon value='mouse' size='1em' color={colors?.text2} style={{verticalAlign: 'middle', marginRight: 4, opacity: 0.6}} />
                Drop files anywhere in this panel to get started
              </motion.div>
            </Column>
      )}
    </Column>
  </Column>
}

export default FilesSidebar;