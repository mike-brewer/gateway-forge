
import { SelectedRegionInfo } from "./selected/SelectedRegionInfo";
import { SelectedRoadInfo } from "./selected/SelectedRoadInfo";
import { SelectedLocationInfo } from "./selected/SelectedLocationInfo";
import { SelectedLandmassInfo } from "./selected/SelectedLandmassInfo";
import { SelectedStampInfo } from "./selected/SelectedStampInfo";
import { SelectedMultiStampInfo } from "./selected/SelectedMultiStampInfo";
import { SelectedMultiLocationInfo } from "./selected/SelectedMultiLocationInfo";
import { SelectedMultiRegionInfo } from "./selected/SelectedMultiRegionInfo";
import { SelectedMultiRoadInfo } from "./selected/SelectedMultiRoadInfo";
import { SelectedMultiLandmassInfo } from "./selected/SelectedMultiLandmassInfo";
import { SelectedTextInfo } from "./selected/SelectedTextInfo";
import { SelectedMultiTextInfo } from "./selected/SelectedMultiTextInfo";







// ── Dispatcher ───────────────────────────────────────────────────────────

export const SelectedInfo = ({ selected, allLayers, setSelected, colors, updateLayer, selectedLayer, onEditVertices, editingRegion, onSaveVertices, onCancelVertices, pushHistory }) => {
    if (selected?.region) {
        return <SelectedRegionInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} onEditVertices={onEditVertices} editingRegion={editingRegion} onSaveVertices={onSaveVertices} onCancelVertices={onCancelVertices} pushHistory={pushHistory} />;
    }
    if (selected?.road) {
        return <SelectedRoadInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} onEditVertices={onEditVertices} editingRegion={editingRegion} onSaveVertices={onSaveVertices} onCancelVertices={onCancelVertices} pushHistory={pushHistory} />;
    }
    if (selected?.location) {
        return <SelectedLocationInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} selectedLayer={selectedLayer} pushHistory={pushHistory} />;
    }
    if (selected?.landmass) {
        return <SelectedLandmassInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    if (selected?.stamp) {
        return <SelectedStampInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    if (selected?.text) {
        return <SelectedTextInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} selectedLayer={selectedLayer} pushHistory={pushHistory} />;
    }
    if (selected?.stamps) {
        return <SelectedMultiStampInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    if (selected?.locations) {
        return <SelectedMultiLocationInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    if (selected?.regions) {
        return <SelectedMultiRegionInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    if (selected?.roads) {
        return <SelectedMultiRoadInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    if (selected?.landmasses) {
        return <SelectedMultiLandmassInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    if (selected?.texts) {
        return <SelectedMultiTextInfo selected={selected} allLayers={allLayers} setSelected={setSelected} colors={colors} updateLayer={updateLayer} pushHistory={pushHistory} />;
    }
    return null;
}
