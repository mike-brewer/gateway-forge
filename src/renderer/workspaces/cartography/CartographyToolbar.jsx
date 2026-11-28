import { useCallback, useMemo } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import * as PIXI from "pixi.js";
import { useStateStore } from "../../stores/useStateStore";
import { capitalize } from "../../utils/helpers";
import { useMenuStore } from "../../stores/useMenuStore";
import { useHistory } from "../../utils/history";
import { DateControls } from "../calendar/utils/DateControls";

const api = window.api;




const VIEW_GROUP = ['surface', 'planet'];


export const CartographyToolbar = ({ calendar, mapView, layoutIndex, colors, pixiAppRef }) => {
    const updateLayout = useStateStore((s) => s.updateLayout);
    const cartographyPanel     = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.cartographyPanel);
    const systemPanel           = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.systemPanel);
    const planetPanel           = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.planetPanel);
    const { undo, redo, canUndo, canRedo } = useHistory();
    

    const collectProceduralBorders = useCallback((root) => {
        const out = [];
        if (!root?.children?.length) return out;

        const stack = [root];
        while (stack.length) {
            const node = stack.pop();
            if (typeof node?.label === 'string' && node.label.startsWith('procedural-border-')) {
                out.push(node);
            }
            if (node?.children?.length) {
                for (let i = 0; i < node.children.length; i++) stack.push(node.children[i]);
            }
        }
        return out;
    }, []);

    const getSurfaceExportSize = useCallback(async (surfaceRefs) => {
        const fallback = {
            width: Math.max(1, Math.round(surfaceRefs?.dimensionsRef?.current?.width || 2048)),
            height: Math.max(1, Math.round(surfaceRefs?.dimensionsRef?.current?.height || 2048)),
        };

        const layers = surfaceRefs?.mapLayersRef?.current;
        if (!Array.isArray(layers) || layers.length === 0) return fallback;

        const hidden = surfaceRefs?.hiddenLayerIdsRef?.current ?? [];
        const visibleLayers = layers.filter((l) => !hidden.includes(l.id));

        let width = 0;
        let height = 0;

        const imageLayers = visibleLayers.filter((l) => l.type === 'image' && l.imagePath);
        for (const layer of imageLayers) {
            try {
                const meta = await api?.tiles?.meta(layer.imagePath);
                if (meta?.ok && Number.isFinite(meta.width) && Number.isFinite(meta.height)) {
                    width = Math.max(width, Math.round(meta.width));
                    height = Math.max(height, Math.round(meta.height));
                }
            } catch {
                // ignore per-layer meta errors and continue
            }
        }

        const proceduralLayers = visibleLayers.filter((l) => l.type === 'procedural');
        for (const layer of proceduralLayers) {
            const sw = Number(layer?.size?.w);
            const sh = Number(layer?.size?.h);
            if (Number.isFinite(sw) && sw > 0) width = Math.max(width, Math.round(sw));
            if (Number.isFinite(sh) && sh > 0) height = Math.max(height, Math.round(sh));
        }

        if (width <= 0 || height <= 0) return fallback;
        return { width: Math.max(1, width), height: Math.max(1, height) };
    }, []);

    const getRendererMaxDimension = useCallback((app) => {
        const fallback = 8192;
        try {
            const gl = app?.renderer?.gl || app?.renderer?.context?.gl;
            const maxTextureSize = gl?.getParameter?.(gl.MAX_TEXTURE_SIZE);
            if (Number.isFinite(maxTextureSize) && maxTextureSize > 0) {
                return Math.max(1, Math.round(maxTextureSize));
            }
        } catch {
            // fallback below
        }
        return fallback;
    }, []);

    const getMaxStitchDimension = useCallback(() => {
        const fallback = 16384;
        try {
            if (typeof OffscreenCanvas !== 'undefined') {
                const test = new OffscreenCanvas(fallback, fallback);
                if (test.width === fallback && test.height === fallback) return fallback;
            }
            if (typeof document !== 'undefined') {
                const canvas = document.createElement('canvas');
                canvas.width = fallback;
                canvas.height = fallback;
                if (canvas.width === fallback && canvas.height === fallback) return fallback;
            }
        } catch {
            // fallback below
        }
        return 8192;
    }, []);

    const downloadBlobAsPng = useCallback((blob, filename) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, []);

    const createExactSizeCanvas = useCallback((width, height) => {
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));
        if (typeof OffscreenCanvas !== 'undefined') {
            return new OffscreenCanvas(w, h);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        return canvas;
    }, []);

    const canvasToPngBlob = useCallback(async (canvas) => {
        if (typeof canvas.convertToBlob === 'function') {
            return canvas.convertToBlob({ type: 'image/png' });
        }
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error('CartographyToolbar: failed to encode PNG blob'));
            }, 'image/png');
        });
    }, []);

    const drawExtractedCanvasLogical = useCallback((ctx, extractedCanvas, dx, dy, logicalWidth, logicalHeight) => {
        const w = Math.max(1, Math.round(logicalWidth));
        const h = Math.max(1, Math.round(logicalHeight));
        // Use the full extracted canvas (which may be DPR-scaled) as the source,
        // and let drawImage scale it down to the exact logical destination dimensions.
        ctx.drawImage(extractedCanvas, 0, 0, extractedCanvas.width, extractedCanvas.height, dx, dy, w, h);
    }, []);

    const exportMap = useCallback(async () => {
        const app = pixiAppRef?.current;
        if (!app?.renderer?.extract) {
            console.warn('CartographyToolbar: PixiJS app not ready for export');
            return;
        }

        const surfaceRefs = app._gwfSurfaceRefs;
        const root = surfaceRefs?.rootRef?.current || app.stage?.children?.[0] || null;

        // Wait for any inflight tile / texture requests to settle (max 8 s).
        // Tiles arriving after this snapshot won't appear, but at least all
        // tiles that were already loaded will be captured.
        const inflightRef = app._gwfInflightRef;
        if (inflightRef) {
            const deadline = Date.now() + 8000;
            while (inflightRef.current?.size > 0 && Date.now() < deadline) {
                await new Promise((r) => setTimeout(r, 80));
            }
        }

        const borders = collectProceduralBorders(app.stage);
        const oldVisible = borders.map((b) => b.visible);

        const requestedExportSize = await getSurfaceExportSize(surfaceRefs);
        const requestedWidth = Math.max(1, Math.round(requestedExportSize.width));
        const requestedHeight = Math.max(1, Math.round(requestedExportSize.height));
        const rendererMaxDimension = getRendererMaxDimension(app);
        const stitchMaxDimension = getMaxStitchDimension();
        const needsTiledExport = requestedWidth > rendererMaxDimension || requestedHeight > rendererMaxDimension;
        const canStitchFinalImage = requestedWidth <= stitchMaxDimension && requestedHeight <= stitchMaxDimension;
        const tileSize = Math.max(1, Math.min(rendererMaxDimension, 4096));

        const restore = {
            zoom: surfaceRefs?.zoomRef?.current,
            pan: surfaceRefs?.panRef?.current,
            dims: surfaceRefs?.dimensionsRef?.current,
            rootPosX: root?.position?.x,
            rootPosY: root?.position?.y,
            rootScaleX: root?.scale?.x,
            rootScaleY: root?.scale?.y,
            rendererWidth: app.renderer?.width,
            rendererHeight: app.renderer?.height,
            hitArea: app.stage?.hitArea,
        };

        const settleAndRender = async ({ width, height, panX, panY }) => {
            if (surfaceRefs?.zoomRef) surfaceRefs.zoomRef.current = 1;
            if (surfaceRefs?.panRef) surfaceRefs.panRef.current = { x: panX, y: panY };
            if (surfaceRefs?.dimensionsRef) {
                surfaceRefs.dimensionsRef.current = { width, height };
            }
            if (root?.position && root?.scale) {
                root.position.set(panX, panY);
                root.scale.set(1, 1);
            }
            if (app.renderer?.resize) app.renderer.resize(width, height);
            if (app.stage) app.stage.hitArea = new PIXI.Rectangle(0, 0, width, height);
            if (surfaceRefs?.dirtyRef) surfaceRefs.dirtyRef.current = true;

            const settleDeadline = Date.now() + 8000;
            do {
                app.renderer.render({ container: app.stage });
                await new Promise((r) => setTimeout(r, 50));
            } while (
                Date.now() < settleDeadline
                && ((surfaceRefs?.dirtyRef?.current === true) || (inflightRef?.current?.size > 0))
            );

            app.renderer.render({ container: app.stage });
        };

        try {
            for (let i = 0; i < borders.length; i++) borders[i].visible = false;

            if (!needsTiledExport) {
                await settleAndRender({
                    width: requestedWidth,
                    height: requestedHeight,
                    panX: 0,
                    panY: 0,
                });

                const extractedCanvas = await app.renderer.extract.canvas({
                    target: app.stage,
                    frame: new PIXI.Rectangle(0, 0, requestedWidth, requestedHeight),
                });

                const exactCanvas = createExactSizeCanvas(requestedWidth, requestedHeight);
                const exactCtx = exactCanvas.getContext('2d');
                if (!exactCtx) throw new Error('CartographyToolbar: unable to create exact-size export context');
                drawExtractedCanvasLogical(exactCtx, extractedCanvas, 0, 0, requestedWidth, requestedHeight);

                const blob = await canvasToPngBlob(exactCanvas);
                downloadBlobAsPng(blob, 'map-export.png');
            } else if (canStitchFinalImage) {
                console.warn(
                    `CartographyToolbar: using tiled export for ${requestedWidth}x${requestedHeight} (tile size ${tileSize}px).`
                );

                const outputCanvas = createExactSizeCanvas(requestedWidth, requestedHeight);
                const outputCtx = outputCanvas.getContext('2d');
                if (!outputCtx) {
                    throw new Error('CartographyToolbar: unable to allocate output canvas for tiled export');
                }

                for (let tileY = 0; tileY < requestedHeight; tileY += tileSize) {
                    for (let tileX = 0; tileX < requestedWidth; tileX += tileSize) {
                        const tileWidth = Math.min(tileSize, requestedWidth - tileX);
                        const tileHeight = Math.min(tileSize, requestedHeight - tileY);

                        await settleAndRender({
                            width: tileWidth,
                            height: tileHeight,
                            panX: -tileX,
                            panY: -tileY,
                        });

                        const tileCanvas = await app.renderer.extract.canvas({
                            target: app.stage,
                            frame: new PIXI.Rectangle(0, 0, tileWidth, tileHeight),
                        });
                        drawExtractedCanvasLogical(outputCtx, tileCanvas, tileX, tileY, tileWidth, tileHeight);
                    }
                }

                const blob = await canvasToPngBlob(outputCanvas);

                downloadBlobAsPng(blob, 'map-export.png');
            } else {
                console.warn(
                    `CartographyToolbar: requested export ${requestedWidth}x${requestedHeight} exceeds stitch canvas limit (${stitchMaxDimension}); exporting per-tile PNG files instead.`
                );

                for (let tileY = 0; tileY < requestedHeight; tileY += tileSize) {
                    for (let tileX = 0; tileX < requestedWidth; tileX += tileSize) {
                        const tileWidth = Math.min(tileSize, requestedWidth - tileX);
                        const tileHeight = Math.min(tileSize, requestedHeight - tileY);

                        await settleAndRender({
                            width: tileWidth,
                            height: tileHeight,
                            panX: -tileX,
                            panY: -tileY,
                        });

                        const tileCanvas = await app.renderer.extract.canvas({
                            target: app.stage,
                            frame: new PIXI.Rectangle(0, 0, tileWidth, tileHeight),
                        });
                        const exactTileCanvas = createExactSizeCanvas(tileWidth, tileHeight);
                        const exactTileCtx = exactTileCanvas.getContext('2d');
                        if (!exactTileCtx) {
                            throw new Error('CartographyToolbar: unable to create exact-size tile context');
                        }
                        drawExtractedCanvasLogical(exactTileCtx, tileCanvas, 0, 0, tileWidth, tileHeight);
                        const tileBlob = await canvasToPngBlob(exactTileCanvas);
                        downloadBlobAsPng(tileBlob, `map-export-x${tileX}-y${tileY}.png`);
                    }
                }
            }
        } finally {
            for (let i = 0; i < borders.length; i++) borders[i].visible = oldVisible[i];

            // Restore interactive viewport state.
            if (surfaceRefs?.zoomRef && Number.isFinite(restore.zoom)) {
                surfaceRefs.zoomRef.current = restore.zoom;
            }
            if (surfaceRefs?.panRef && restore.pan) {
                surfaceRefs.panRef.current = restore.pan;
            }
            if (surfaceRefs?.dimensionsRef && restore.dims) {
                surfaceRefs.dimensionsRef.current = restore.dims;
            }
            if (root?.position && root?.scale) {
                if (Number.isFinite(restore.rootPosX) && Number.isFinite(restore.rootPosY)) {
                    root.position.set(restore.rootPosX, restore.rootPosY);
                }
                if (Number.isFinite(restore.rootScaleX) && Number.isFinite(restore.rootScaleY)) {
                    root.scale.set(restore.rootScaleX, restore.rootScaleY);
                }
            }
            if (app.renderer?.resize && Number.isFinite(restore.rendererWidth) && Number.isFinite(restore.rendererHeight)) {
                const width = Math.max(1, Math.round(restore.rendererWidth));
                const height = Math.max(1, Math.round(restore.rendererHeight));
                app.renderer.resize(width, height);
            }
            if (app.stage) app.stage.hitArea = restore.hitArea || null;
            if (surfaceRefs?.dirtyRef) surfaceRefs.dirtyRef.current = true;
            app.renderer.render({ container: app.stage });
        }
    }, [canvasToPngBlob, collectProceduralBorders, createExactSizeCanvas, downloadBlobAsPng, drawExtractedCanvasLogical, getMaxStitchDimension, getRendererMaxDimension, getSurfaceExportSize, pixiAppRef]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('cartography-options-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            collection: [
                { label: 'Export as PNG', value: 'export-png' },
            ],
            onSelect: (item) => {
                closeMenu('cartography-options-menu');
                if (item.value === 'export-png') {
                    exportMap();
                }
            }
        });
    }, [exportMap]);



    const selectMapView = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('map-view-select-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            collection: [
                { label: 'Surface', value: 'surface' },
                { label: 'Planet', value: 'planet' },
                { label: 'System', value: 'system' },
                { label: 'Galaxy', value: 'galaxy', disabled: true, description: 'Coming soon' },
            ],
            onSelect: (item) => {
                const panelUpdates = { mapView: item.value };
                if (item.value === 'planet') {
                    // Layers open in surface → keep layers, force-close planet settings panel
                    // No layers open → leave planet settings panel in its previous state
                    if (cartographyPanel === 'layers') {
                        panelUpdates.planetPanel = null;
                    }
                }
                updateLayout(layoutIndex, panelUpdates);
                closeMenu('map-view-select-menu');
            }
        });
    }, [cartographyPanel, layoutIndex, updateLayout]);



    const toggleLayerPanel = useCallback(() => {
        const next = cartographyPanel === "layers" ? null : "layers";
        updateLayout(layoutIndex, { cartographyPanel: next, ...(next === 'layers' && mapView === 'planet' ? { planetPanel: null } : {}) });
    }, [cartographyPanel, layoutIndex, mapView, updateLayout]);

    const toggleSystemPanel = useCallback(() => {
        updateLayout(layoutIndex, { systemPanel: systemPanel === 'panel' ? null : 'panel' });
    }, [systemPanel, layoutIndex, updateLayout]);

    const togglePlanetPanel = useCallback(() => {
        const next = planetPanel === 'panel' ? null : 'panel';
        updateLayout(layoutIndex, { planetPanel: next, ...(next === 'panel' ? { cartographyPanel: null } : {}) });
    }, [planetPanel, layoutIndex, updateLayout]);


    return <Column style={{position: 'absolute', left: 0, top: 0, right: 0, zIndex: 10, overflow: 'hidden', flexShrink: 0, pointerEvents: 'none', fontSize: '0.9em'}}>
        <Row style={{margin: 5, overflow: 'auto hidden', flexShrink: 0, gap: 5}}>
            <Row style={{borderRadius: 5, overflow: 'hidden', flexShrink: 0, pointerEvents: 'all', gap: 2}}>
                <Icon value='options' size='1.2em' style={{padding: 5}} bg={colors?.bg2} hvBg={colors?.bg3} onClick={openOptions} />
                
                {mapView === 'surface' && <>
                    <Icon value='layers' size='1.2em' style={{padding: 5}} bg={colors?.bg2} hvBg={colors?.bg3} onClick={toggleLayerPanel} selected={cartographyPanel === 'layers'} />
                </>}

                {mapView === 'planet' && <Row>
                    <Icon value='controls' size='1.2em' style={{padding: 5}} bg={colors?.bg2} hvBg={colors?.bg3} onClick={togglePlanetPanel} selected={planetPanel === 'panel'} />
                    <Icon value='layers' size='1.2em' style={{padding: 5}} bg={colors?.bg2} hvBg={colors?.bg3} onClick={toggleLayerPanel} selected={cartographyPanel === 'layers'} />
                </Row>}

                {mapView === 'system' && <>
                    <Icon value='controls' size='1.2em' style={{padding: 5}} bg={colors?.bg2} hvBg={colors?.bg3} onClick={toggleSystemPanel} selected={systemPanel === 'panel'} />
                </>}

                
                
            </Row>

            <Row style={{borderRadius: 5, overflow: 'hidden', flexShrink: 0, pointerEvents: 'all', gap: 2}}>
                
                <Icon value='down' flip={true} label={capitalize(mapView ?? 'surface')} style={{padding: 5}} bg={colors?.bg2} hvBg={colors?.bg3} onClick={selectMapView} />
            </Row>

            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0, pointerEvents: 'all'}}>
                <Icon value='undo' style={{padding: 5}} size='1.2em' hvBg={colors?.bg3} onClick={undo} color={canUndo ? colors?.text_dark : colors?.bg3} />
                <Icon value='redo' style={{padding: 5}} size='1.2em' hvBg={colors?.bg3} onClick={redo} color={canRedo ? colors?.text_dark : colors?.bg3} />
            </Row>

            

            <GSpacer />

            <DateControls
                calendar={calendar}
                colors={colors}
                layoutIndex={layoutIndex}
            />
        </Row>
    </Column>
};