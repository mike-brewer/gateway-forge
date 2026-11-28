import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom"
import { Input, ToggleInput } from "../../../common/input";
import { useImage } from "../../../utils/hooks/useImage";
import { useStateStore } from "../../../stores/useStateStore";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { capitalize, ID } from "../../../utils/helpers";


const SettingRow = ({ label, children }) => (
    <Row style={{ padding: '3px 10px', alignItems: 'center', gap: 6 }}>
        <div style={{ flexShrink: 0 }}>{label}</div>
        <GSpacer />
        {children}
    </Row>
);


/** Thumbnail for a single image in the collection grid.
 *  Uses IntersectionObserver for lazy loading — images are only fetched
 *  when the thumbnail scrolls into view. */
const CollectionImage = ({ imagePath, colors, layer, updateLayer, isActive, onSelect }) => {
    const containerRef = useRef(null);
    const [isVisible, setIsVisible] = useState(false);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const observer = new IntersectionObserver(
            ([entry]) => { if (entry.isIntersecting) { setIsVisible(true); observer.disconnect(); } },
            { rootMargin: '100px' }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    // Only load the image when the thumbnail is visible
    const imgData = useImage(isVisible ? imagePath : null);

    const handleContextMenu = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('stamp-collection-ctx', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: 'Remove Image', icon: 'delete', color: '#e06060', action: () => {
                    const newCollection = (layer?.imageCollection || []).filter((p) => p !== imagePath);
                    updateLayer(layer.id, { imageCollection: newCollection });
                    closeMenu('stamp-collection-ctx');
                }},
            ]}],
        });
    }, [imagePath, layer, updateLayer]);

    return (
        <div
            ref={containerRef}
            style={{
                width: 44, height: 44, borderRadius: 4, overflow: 'hidden',
                border: isActive ? `2px solid ${colors?.accent || '#5599ff'}` : `1px solid ${colors?.bg3}`,
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: isActive ? (colors?.bg3) : colors?.bg2,
            }}
            title={imagePath}
            onClick={onSelect}
            onContextMenu={handleContextMenu}
        >
            {imgData?.src
                ? <img src={imgData.src} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                : <Icon value='image' style={{ opacity: 0.3 }} />
            }
        </div>
    );
};


export const StampLayerSettings = ({ layoutIndex, layer, colors, entityId, updateLayer }) => {
    const [draggingOver, setDraggingOver] = useState(false);
    const [collectionDragging, setCollectionDragging] = useState(false);
    const [imgSize, setImgSize] = useState(null);
    const [modeHover, setModeHover] = useState('single');
    const stampMode = useMemo(() => layer?.stampMode || 'single', [layer]); // 'single' or 'area'
    const [savingStampCollection, setSavingStampCollection] = useState(false);
    const [stampCollectionName, setStampCollectionName] = useState('');
    const imgData = useImage(layer?.imagePath);

    // Procedural layers available for clip boundary
    const allLayers = useEntitiesStore((s) => s.byId[entityId]?.data?.mapLayers || []);
    const proceduralLayers = useMemo(() => allLayers.filter((l) => l.type === 'procedural'), [allLayers]);
    const clipLayer = useMemo(() => proceduralLayers.find((l) => l.id === layer?.clipLayerId), [proceduralLayers, layer?.clipLayerId]);
    const clipLayerIsLandmass = clipLayer?.mode === 'landmass';

    // Reset dimensions whenever the image path changes
    useEffect(() => { setImgSize(null); }, [layer?.imagePath]);


    /** Drop handler for single-mode image */
    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDraggingOver(false);
        let relFiles = e.dataTransfer.getData('application/file-path');
        let fileKind = e.dataTransfer.getData('application/file-kind');
        if (!['image'].includes(fileKind)) return;

        if (relFiles) {
            updateLayer(layer.id, { imagePath: relFiles });
        };
    }, [layer, updateLayer]);

    /** Drop handler for area-mode image collection (adds to array, avoids duplicates) */
    const handleCollectionDrop = useCallback((e) => {
        e.preventDefault();
        setCollectionDragging(false);
        let relFiles = e.dataTransfer.getData('application/file-path');
        let fileKind = e.dataTransfer.getData('application/file-kind');
        if (!['image'].includes(fileKind)) return;

        if (relFiles) {
            const existing = layer?.imageCollection || [];
            if (!existing.includes(relFiles)) {
                updateLayer(layer.id, { imageCollection: [...existing, relFiles] });
            }
        };
    }, [layer, updateLayer]);



    const selectStampGroup = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        // Collect all unique non-empty group IDs from placed stamps
        const groups = [...new Set(
            (layer?.collection || []).map((s) => s.group).filter(Boolean)
        )].sort();

        if (groups.length === 0) return;

        const collectionGroup = groups?.map((g) => ({ label: capitalize(g), value: g })) || [];

        openMenu('stamp-group-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: collectionGroup,
            onSelect: (item) => {
                updateLayer(layer.id, { stampGroup: item.value });
                closeMenu('stamp-group-select');
            },
            onRemove: () => {
                updateLayer(layer.id, { stampGroup: null });
                closeMenu('stamp-group-select');
            }
        });
    }, [layer, updateLayer]);



    const selectStampCollection = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;

        const stampCollection = useStateStore.getState().state?.stampCollections || [];
        const collectionOptions = stampCollection.map((c) => ({ label: c.name, value: c.id }));

        openMenu('stamp-collection-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: collectionOptions,
            onSelect: (item) => {
                const selectedCollection = stampCollection.find((c) => c.id === item.value);
                if (selectedCollection) {
                    updateLayer(layer.id, { imageCollection: selectedCollection.images });
                }
                const closeMenu = useMenuStore.getState().closeGroup;
                closeMenu('stamp-collection-select');
            }
        });
    }, [layer, updateLayer]);


    const saveImageCollection = useCallback(() => {
        if (!stampCollectionName) return;
        const stampCollection = {
            id: `stamps-${ID()}`,
            name: stampCollectionName,
            images: layer?.imageCollection || [],
        };
        const updateState = useStateStore.getState().update;
        updateState({ stampCollections: [...(useStateStore.getState().state?.stampCollections || []), stampCollection] });
        setSavingStampCollection(false);
        setStampCollectionName('');
    }, [layer, updateLayer, stampCollectionName, colors, setSavingStampCollection, setStampCollectionName]);



    const openCollectionOptions = useCallback((e) => {
        // clear the image collection for this layer

        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('stamp-collection-options', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: 'Clear Collection', icon: 'delete', color: colors?.red, action: () => {
                    updateLayer(layer.id, { imageCollection: [] });
                    closeMenu('stamp-collection-options');
                }},
            ]}],
        });
    }, [layer, updateLayer, colors]);






    return <Column style={{fontSize: '0.9em', overflow: 'hidden auto', scrollbarWidth: 'thin'}}>
        {/* ── Mode toggle ── */}
        <Row style={{margin: 5, background: colors?.bg2, borderRadius: 4, overflow: 'hidden', flexShrink: 0}}>
            <Row style={{padding: '2px 5px', justifyContent: 'center', flexGrow: 1, cursor: 'pointer', background: ((stampMode === 'single' || modeHover === 'single') ? colors?.bg3 : 'transparent'), color: ((stampMode === 'single' || modeHover === 'single') ? colors?.text : colors?.text_dark)}} onMouseEnter={() => setModeHover('single')} onMouseLeave={() => setModeHover(null)} onClick={() => updateLayer(layer.id, { stampMode: 'single' })}>Single</Row>
            <Row style={{padding: '2px 5px', justifyContent: 'center', flexGrow: 1, cursor: 'pointer', background: ((stampMode === 'area' || modeHover === 'area') ? colors?.bg3 : 'transparent'), color: ((stampMode === 'area' || modeHover === 'area') ? colors?.text : colors?.text_dark)}} onMouseEnter={() => setModeHover('area')} onMouseLeave={() => setModeHover(null)} onClick={() => updateLayer(layer.id, { stampMode: 'area' })}>Area</Row>
        </Row>

        {/* ── Single mode: active image preview + image collection ── */}
        {stampMode === 'single' && <>
            {/* Active image preview (drop zone for quick single-image set) */}
            <Row style={{overflow: 'hidden', margin: 5, flexShrink: 0}} onDragEnter={() => setDraggingOver(true)} onDragLeave={() => setDraggingOver(false)} onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
                {imgData?.src
                    ? <img
                        src={imgData.src}
                        style={{maxWidth: '100%', borderRadius: 4, width: 100, margin: 'auto'}}
                        title='Drag + Drop to change image'
                        onLoad={(e) => setImgSize({ width: e.target.naturalWidth, height: e.target.naturalHeight })}
                      />
                    : <Row style={{pointerEvents: 'none', flexGrow: 1, margin: 10, borderRadius: 5, border: `2px dashed ${colors?.bg3}`, color: colors?.bg3, justifyContent: 'center', padding: 10, background: draggingOver ? colors?.bg2 : 'transparent'}}>
                        <div>Drag + Drop Image</div>
                    </Row>
                }
            </Row>

            {/* Image collection for single mode */}
            <SettingRow label='Image Collection'>
                <Row style={{alignItems: 'center'}}>
                    {savingStampCollection
                        ? <Icon value='close' size='1.2em' hvColor={colors?.red} onClick={() => { setSavingStampCollection(false); setStampCollectionName(''); }}  />
                        : <Icon value='save' size='1.2em' hvColor={colors?.green} onClick={() => { setSavingStampCollection(true); setStampCollectionName(''); }}  />}
                    <Icon value='down' size='1.2em' onClick={selectStampCollection} />
                    <Icon value='options' size='1.2em' onClick={openCollectionOptions} />
                </Row>
            </SettingRow>

            {savingStampCollection && <Row style={{margin: '5px 10px'}}>
                <Input value={stampCollectionName || ''} onChange={(v) => setStampCollectionName(v)} placeholder='Collection Name' style={{margin: '0px 5px', flexGrow: 1}} />
                <Icon value='save' size='1.2em' color={colors?.green} onClick={saveImageCollection} />

            </Row>}

            <div
                style={{
                    display: 'flex', flexWrap: 'wrap', gap: 4, padding: '0 5px 5px',
                    minHeight: 50, borderRadius: 4, margin: '0 5px',
                    border: collectionDragging ? `2px dashed ${colors?.accent || colors?.bg3}` : `2px dashed transparent`,
                    background: collectionDragging ? colors?.bg2 : 'transparent',
                    flexShrink: 0
                }}
                onDragEnter={() => setCollectionDragging(true)}
                onDragLeave={() => setCollectionDragging(false)}
                onDrop={handleCollectionDrop}
                onDragOver={(e) => e.preventDefault()}>
                {(layer?.imageCollection || []).map((imgPath, idx) => (
                    <CollectionImage
                        key={imgPath + idx}
                        imagePath={imgPath}
                        colors={colors}
                        layer={layer}
                        updateLayer={updateLayer}
                        isActive={layer?.imagePath === imgPath}
                        onSelect={() => updateLayer(layer.id, { imagePath: imgPath })}
                    />
                ))}
                {(!layer?.imageCollection || layer.imageCollection.length === 0) && (
                    <Row style={{pointerEvents: 'none', flexGrow: 1, borderRadius: 5, border: `2px dashed ${colors?.bg3}`, color: colors?.bg3, justifyContent: 'center', padding: 10}}>
                        <div>Drag + Drop Images</div>
                    </Row>
                )}
            </div>

            {/* Random cycle toggle — auto-switch image from collection on each placement */}
            {(layer?.imageCollection || []).length > 1 && (
                <SettingRow label="Random Cycle">
                    <ToggleInput
                        value={!!layer?.stampRandomCycle}
                        onToggle={() => updateLayer(layer.id, { stampRandomCycle: !layer?.stampRandomCycle })}
                        colors={colors}
                    />
                </SettingRow>
            )}
        </>}

        {/* ── Area mode: image collection + area settings ── */}
        {stampMode === 'area' && <>
            {/* Image collection grid */}
            <SettingRow label='Image Collection'>
                <Row style={{alignItems: 'center'}}> 
                    {savingStampCollection
                        ? <Icon value='close' size='1.2em' hvColor={colors?.red} onClick={() => { setSavingStampCollection(false); setStampCollectionName(''); }}  />
                        : <Icon value='save' size='1.2em' hvColor={colors?.green} onClick={() => { setSavingStampCollection(true); setStampCollectionName(''); }}  />}
                    <Icon value='down' size='1.2em' onClick={selectStampCollection} />
                </Row>
            </SettingRow>


            {savingStampCollection && <Row style={{margin: '5px 10px'}}>
                <Input value={stampCollectionName || ''} onChange={(v) => setStampCollectionName(v)} placeholder='Collection Name' style={{margin: '0px 5px', flexGrow: 1}} />
                <Icon value='save' size='1.2em' color={colors?.green} onClick={saveImageCollection} />
            </Row>}

            <div
                style={{
                    display: 'flex', flexWrap: 'wrap', gap: 4, padding: '0 5px 5px',
                    minHeight: 50, borderRadius: 4, margin: '0 5px',
                    border: collectionDragging ? `2px dashed ${colors?.accent || colors?.bg3}` : `2px dashed transparent`,
                    background: collectionDragging ? colors?.bg2 : 'transparent',
                }}
                onDragEnter={() => setCollectionDragging(true)}
                onDragLeave={() => setCollectionDragging(false)}
                onDrop={handleCollectionDrop}
                onDragOver={(e) => e.preventDefault()}>
                {(layer?.imageCollection || []).map((imgPath, idx) => (
                    <CollectionImage key={imgPath + idx} imagePath={imgPath} colors={colors} layer={layer} updateLayer={updateLayer} isActive={false} onSelect={() => {}} />
                ))}
                {(!layer?.imageCollection || layer.imageCollection.length === 0) && (
                    <Row style={{pointerEvents: 'none', flexGrow: 1, borderRadius: 5, border: `2px dashed ${colors?.bg3}`, color: colors?.bg3, justifyContent: 'center', padding: 10}}>
                        <div>Drag + Drop Images</div>
                    </Row>
                )}
            </div>

            {/* Area radius */}
            <SettingRow label="Area Radius">
                <Input
                    type="number"
                    value={layer?.stampArea ?? 200}
                    onBlur={(v) => updateLayer(layer.id, { stampArea: Math.max(10, Number(v) || 200) })}
                    blurOnEnter
                    style={{ width: 70, textAlign: 'right' }}
                    min={10}
                />
            </SettingRow>

            {/* Count range */}
            <SettingRow label="Count">
                <Row style={{ gap: 4, alignItems: 'center' }}>
                    <Input
                        type="number"
                        value={layer?.stampCountMin ?? 3}
                        onBlur={(v) => updateLayer(layer.id, { stampCountMin: Math.max(1, Number(v) || 3) })}
                        blurOnEnter
                        style={{ width: 45, textAlign: 'right' }}
                        min={1}
                    />
                    <div style={{ color: colors?.text_dark }}>–</div>
                    <Input
                        type="number"
                        value={layer?.stampCountMax ?? 8}
                        onBlur={(v) => updateLayer(layer.id, { stampCountMax: Math.max(1, Number(v) || 8) })}
                        blurOnEnter
                        style={{ width: 45, textAlign: 'right' }}
                        min={1}
                    />
                </Row>
            </SettingRow>

            {/* Size variance */}
            <SettingRow label="Size Variance">
                <Input
                    type="number"
                    value={layer?.stampSizeVariance ?? 0.3}
                    onBlur={(v) => updateLayer(layer.id, { stampSizeVariance: Math.min(1, Math.max(0, Number(v))) })}
                    blurOnEnter
                    style={{ width: 70, textAlign: 'right' }}
                    min={0} max={1} step={0.05}
                />
            </SettingRow>
        </>}

        {/* Default stamp size when placing new stamps */}
        <SettingRow label="Stamp Size">
            <Input
                type="number"
                value={layer?.stampSize ?? 100}
                onBlur={(v) => updateLayer(layer.id, { stampSize: Math.max(1, Number(v) || 100) })}
                blurOnEnter
                style={{ width: 70, textAlign: 'right' }}
                min={1}
            />
        </SettingRow>

        {/* Default opacity for new stamps */}
        <SettingRow label="Opacity">
            <Input
                type="number"
                value={layer?.stampOpacity ?? 1}
                onBlur={(v) => updateLayer(layer.id, { stampOpacity: v !== '' && v != null ? Math.min(1, Math.max(0, Number(v))) : 1 })}
                blurOnEnter
                style={{ width: 70, textAlign: 'right' }}
                min={0} max={1} step={0.05}
            />
        </SettingRow>

        {/* Stamp group */}
        <SettingRow label="Group">
            <Row style={{ gap: 5, alignItems: 'center' }}>
                <Input
                    value={layer?.stampGroup ?? ''}
                    placeholder='Group ID'
                    onBlur={(v) => updateLayer(layer.id, { stampGroup: v })}
                    blurOnEnter={true}
                    style={{ width: 120, textAlign: 'right' }}
                />
                <Icon value='down' size='1.2em' onClick={selectStampGroup} />
            </Row>
        </SettingRow>

        {/* ── Clip Boundary ── */}
        <div style={{ borderTop: `1px solid ${colors?.bg3}`, margin: '6px 0 2px' }} />
        <SettingRow label="Clip to Layer">
            <Row style={{ gap: 5, alignItems: 'center' }}>
                <div style={{ fontSize: '0.85em', color: colors?.text_dark, maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {clipLayer ? clipLayer.name : 'None'}
                </div>
                <Icon value='down' size='1.2em' onClick={(e) => {
                    const openMenu = useMenuStore.getState().openRoot;
                    const closeMenu = useMenuStore.getState().closeGroup;
                    const options = [
                        { label: 'None', value: null },
                        ...proceduralLayers.map((l) => ({ label: l.name || l.id, value: l.id }))
                    ];
                    openMenu('stamp-clip-layer-select', {
                        type: 'selection-menu',
                        position: { x: e.clientX, y: e.clientY },
                        collection: options,
                        onSelect: (item) => {
                            updateLayer(layer.id, { clipLayerId: item.value, ...(item.value ? {} : { clipToLandmass: false }) });
                            closeMenu('stamp-clip-layer-select');
                        },
                    });
                }} />
            </Row>
        </SettingRow>

        {clipLayerIsLandmass && (
            <SettingRow label="Clip to Landmass">
                <ToggleInput
                    value={!!layer?.clipToLandmass}
                    onToggle={() => updateLayer(layer.id, { clipToLandmass: !layer?.clipToLandmass })}
                    colors={colors}
                />
            </SettingRow>
        )}
        {!!layer?.clipToLandmass && clipLayerIsLandmass && (
            <SettingRow label="Clip Buffer">
                <Input
                    type="number"
                    value={layer?.clipBuffer ?? 0}
                    onBlur={(v) => updateLayer(layer.id, { clipBuffer: Math.max(0, Number(v) || 0) })}
                    blurOnEnter
                    style={{ width: 70, textAlign: 'right' }}
                    min={0}
                    step={1}
                />
            </SettingRow>
        )}
    </Column>
};