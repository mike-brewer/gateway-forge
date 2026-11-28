import { useCallback, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom"
import { useMenuStore } from "../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { ID } from "../../../utils/helpers";
import { Input } from "../../../common/input";
import { useStateStore } from "../../../stores/useStateStore";
import { ImageLayerSettings } from "./ImageLayerSettings";
import { LocationLayerSettings } from "./LocationLayerSettings";

import { RegionLayerSettings } from "./RegionLayerSettings";
import { PathLayerSettings } from "./PathLayerSettings";
import { ProceduralLayerSettings } from "./ProceduralLayerSettings";
import { StampLayerSettings } from "./StampLayerSettings";
import { TextLayerSettings } from "./TextLayerSettings";
import { useMapLayerOps } from "../surface/utils/useMapLayerOps";









export const CartographyLayersControl = ({ layoutIndex, colors, entityId, pushHistory }) => {
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    const updateLayout = useStateStore((s) => s.updateLayout);
    const selectedLayerId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.cartographyLayerId);

    const ops = useMapLayerOps(entityId);

    const openLayerCreationOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('cartography-layer-create-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            collection: [
                { label: 'Location', value: 'location', icon: 'location' },
                { label: 'Path', value: 'road', icon: 'road' },
                { label: 'Region', value: 'region', icon: 'region' },
                { label: 'Stamp', value: 'stamp', icon: 'stamp' },
                { label: 'Text', value: 'text', icon: 'text' },
                { label: 'Procedural', value: 'procedural', icon: 'function'},
                { label: 'Image', value: 'image', icon: 'image' },

            ],
            onSelect: (item) => {
                let newLayer = { type: item.value, name: `New ${item.label} Layer` };
                if (item.value === 'procedural') {
                    newLayer.mode = 'landmass';
                    newLayer.size = { w: 4096, h: 2048 };
                }
                ops.addLayer(newLayer, pushHistory);
            }
        });
    }, [ops, pushHistory]);



    const openLayerOptions = useCallback((e, layer) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const onDelete = () => {
            ops.deleteLayer(layer.id, pushHistory);
            closeMenu('cartography-layer-options');
        };

        const onDuplicate = () => {
            ops.duplicateLayer(layer.id, pushHistory);
            closeMenu('cartography-layer-options');
        };

        openMenu('cartography-layer-options', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Duplicate Layer', icon: 'copy', action: onDuplicate, colors },
                ]},
                { options: [
                    { label: 'Delete Layer', icon: 'delete', action: onDelete, colors, color: colors?.red }
                ]}
            ]
        });
    }, [ops, pushHistory, colors]);

    const dragIndexRef = useRef(null);
    const [dragOverIndex, setDragOverIndex] = useState(null);

    const reorderLayers = useCallback((fromIndex, toIndex) => {
        ops.reorderLayers(fromIndex, toIndex, pushHistory);
    }, [ops, pushHistory]);





    return <Column style={{flexGrow: 1, width: 250, minWidth: 250, maxWidth: 250, flexShrink: 0, background: colors?.bg1, borderTop: `2px solid ${colors?.bg}`, overflow: 'hidden'}}>
        <Row style={{padding: '5px 5px', borderBottom: `2px solid ${colors?.bg}`, alignItems: 'center', background: colors?.bg3, gap: 5}}>
            <Icon value='layers' size='1.2em' fillOnHover={true} selected={true} />
            <b style={{fontSize: '1.1em', color: colors?.text}}>Layers</b>
            <GSpacer />

            <Icon value='info' size='1em' title={`Drag and Drop to reorder layers.`} fillOnHover={true} style={{padding: '5px'}} />
            <Icon value='add_layer' flip={true} style={{padding: '5px 5px', borderRadius: 5, gap: 5}} hvBg={colors?.bg3} bg={colors?.bg1} fillOnHover={true} onClick={openLayerCreationOptions} />

        </Row>

        <Column style={{overflowY: 'auto', flexDirection: 'column-reverse', fontSize: '0.9em', maxHeight: '50%', minHeight: 100}}>
            <GSpacer />

            {(entity?.data?.mapLayers || []).map((layer, i) => <LayerItem key={layer.id} layer={layer} colors={colors} entityId={entityId}
                updateLayer={ops.updateLayer} index={i} layoutIndex={layoutIndex} updateLayout={updateLayout}
                dragOverIndex={dragOverIndex} dragIndexRef={dragIndexRef}
                onDragStart={() => { dragIndexRef.current = i; }}
                onDragOver={(e) => { e.preventDefault(); setDragOverIndex(i); }}
                onDrop={() => { reorderLayers(dragIndexRef.current, i); dragIndexRef.current = null; setDragOverIndex(null); }}
                onDragEnd={() => { dragIndexRef.current = null; setDragOverIndex(null); }}
                openLayerOptions={(e) => openLayerOptions(e, layer)}
            />)}
        </Column>

        {selectedLayerId && <SelectedLayer 
            layerId={selectedLayerId}
            colors={colors}
            entityId={entityId}
            updateLayer={ops.updateLayer}
            layoutIndex={layoutIndex}
            updateLayout={updateLayout}
        />}
    </Column>
};





const LayerItem = ({ index, layer, colors, entityId, updateLayer, layoutIndex, updateLayout, dragIndexRef, dragOverIndex, onDragStart, onDragOver, onDrop, onDragEnd, openLayerOptions }) => {
    const [hover, setHover] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const isSelected = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.cartographyLayerId === layer.id);
    const isHidden = useStateStore((s) => (s.state?.layouts?.[layoutIndex]?.hiddenCartographyLayerIds ?? []).includes(layer.id));
    const isDragging = dragIndexRef?.current === index;
    const isDragOver = dragOverIndex === index && !isDragging;

    const toggleVisibility = useCallback(() => {
        const current = useStateStore.getState().state?.layouts?.[layoutIndex]?.hiddenCartographyLayerIds ?? [];
        const next = current.includes(layer.id)
            ? current.filter((id) => id !== layer.id)
            : [...current, layer.id];
        updateLayout(layoutIndex, { hiddenCartographyLayerIds: next });
    }, [layoutIndex, layer.id, updateLayout]);

    return <Row draggable onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd}
        style={{padding: 5, background: isDragOver ? colors?.bg3 : isSelected ? colors?.bg2 : hover ? colors?.bg3 : colors?.bg1, alignItems: 'center', borderBottom: `2px solid ${colors?.bg}`,
            borderLeft: isSelected ? `3px solid ${colors?.blue}` : '3px solid transparent',
            opacity: isDragging ? 0.4 : 1, cursor: 'grab'}}
        onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <Icon value={hover ? 'move' : layer?.type} size='1.1em' style={{cursor: 'grab', marginRight: 5}} fillOnHover={true} selected={!isHidden} />
            
        {renaming
            ? <Input value={layer.name} placeholder='Layer Name' style={{padding: '0px 5px', flexGrow: 1, border: 'none', background: colors?.bg, minWidth: 0}}
                onBlur={(newName) => {  updateLayer(layer.id, { name: newName }); setRenaming(false); }} blurOnEnter={true} />
            : <div style={{color: colors?.text, marginLeft: 5}} onContextMenu={() => setRenaming(true)}>{layer.name}</div>}


        <GSpacer />
        <Icon value={isHidden ? 'hidden' : 'visible'} size='1.1em' style={{marginRight: 3}} fillOnHover={true} selected={!isHidden} onClick={toggleVisibility} />
        <Icon value='circle' size='1.1em' fillOnHover={true} selected={isSelected} onClick={() => updateLayout(layoutIndex, { cartographyLayerId: layer.id })} 
            style={{marginRight: 2}} />
        <Icon value='options' size='1.1em'  onClick={openLayerOptions} />
    </Row>

};






const SelectedLayer = ({ layerId, colors, entityId, updateLayer, layoutIndex, updateLayout }) => {
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    const layer = entity?.data?.mapLayers?.find((l) => l.id === layerId);




    if (!layer) return null;


    return <Column style={{ borderTop: `2px solid ${colors?.bg}`, overflow: 'hidden', flexGrow: 1, maxHeight: '70%', marginTop: 'auto'}}>
        {layer?.type === 'location' && <LocationLayerSettings layer={layer} colors={colors} entityId={entityId} updateLayer={updateLayer} layoutIndex={layoutIndex} />}
        {layer?.type === 'region' && <RegionLayerSettings layer={layer} colors={colors} entityId={entityId} updateLayer={updateLayer} layoutIndex={layoutIndex} />}
        {layer?.type === 'road' && <PathLayerSettings layer={layer} colors={colors} entityId={entityId} updateLayer={updateLayer} layoutIndex={layoutIndex} />}
        {layer?.type === 'stamp' && <StampLayerSettings layer={layer} colors={colors} entityId={entityId} updateLayer={updateLayer} layoutIndex={layoutIndex} />}
        {layer?.type === 'text' && <TextLayerSettings layer={layer} colors={colors} entityId={entityId} updateLayer={updateLayer} layoutIndex={layoutIndex} />}
        {layer?.type === 'procedural' && <ProceduralLayerSettings layer={layer} colors={colors} entityId={entityId} updateLayer={updateLayer} layoutIndex={layoutIndex} />}
        {layer?.type === 'image' && <ImageLayerSettings layer={layer} colors={colors} entityId={entityId} updateLayer={updateLayer} layoutIndex={layoutIndex} />}
    </Column>

};







