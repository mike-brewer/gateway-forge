import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Globe from "react-globe.gl";
import ThreeSlippyMapGlobe from "three-slippy-map-globe";
import { Column } from "../../../common/dom";
import ICON from "../../../utils/json/icons.json";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useStateStore } from "../../../stores/useStateStore";
import { resolveTimestampedItem } from "../surface/utils/timestamps";
import { toAbsoluteDate } from "../../calendar/utils/structure";

const api = window.api;
const DEFAULT_MAP_SIZE = { width: 4096, height: 2048, maxZoom: 4 };
const GLOBE_RADIUS = 100;
const PIN_SIZE = 25;

const STATIC_ARRAY = Object.freeze([]);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const xyToLatLon = (x, y, width, height) => {
  const safeW = Math.max(1, width || DEFAULT_MAP_SIZE.width);
  const safeH = Math.max(1, height || DEFAULT_MAP_SIZE.height);
  const nx = clamp((x ?? 0) / safeW, 0, 1);
  const ny = clamp((y ?? 0) / safeH, 0, 1);
  return {
    lat: 90 - ny * 180,
    lon: nx * 360 - 180,
  };
};

const withAlpha = (hex, alpha, fallback = "#ffffff") => {
  const color = typeof hex === "string" && /^#([0-9a-fA-F]{6})$/.test(hex) ? hex : fallback;
  const a = clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1);
  const r = parseInt(color.slice(1, 3), 16);
  const g = parseInt(color.slice(3, 5), 16);
  const b = parseInt(color.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
};

const getAbsolutePoints = (item) => {
  const pts = item?.points || [];
  const cx = item?.x ?? 0;
  const cy = item?.y ?? 0;
  return pts.map((pt) => ({ x: cx + (pt?.x ?? 0), y: cy + (pt?.y ?? 0) }));
};

const ensureClosedLonLat = (coords) => {
  if (!Array.isArray(coords) || coords.length < 3) return coords;
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (!first || !last) return coords;
  if (first[0] === last[0] && first[1] === last[1]) return coords;
  return [...coords, first];
};

const unwrapLongitudes = (ring) => {
  if (!Array.isArray(ring) || ring.length === 0) return ring;
  const out = [[ring[0][0], ring[0][1]]];
  let prevLon = ring[0][0];

  for (let i = 1; i < ring.length; i += 1) {
    const lat = ring[i][1];
    let lon = ring[i][0];

    while (lon - prevLon > 180) lon -= 360;
    while (lon - prevLon < -180) lon += 360;

    out.push([lon, lat]);
    prevLon = lon;
  }

  return out;
};

const signedRingArea = (ring) => {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += (ring[j][0] * ring[i][1]) - (ring[i][0] * ring[j][1]);
  }
  return area / 2;
};

const normalizeOuterRing = (ring) => {
  const closed = ensureClosedLonLat(ring);
  if (!Array.isArray(closed) || closed.length < 4) return closed;

  const open = closed.slice(0, -1);
  const unwrapped = unwrapLongitudes(open);

  // Use CW winding for outer rings — react-globe.gl / Three.js GeoJSON rendering
  // fills the interior when the ring is clockwise. CCW produces the inverted fill
  // (everything outside the polygon gets coloured instead).
  const cw = signedRingArea(unwrapped) < 0 ? unwrapped : [...unwrapped].reverse();
  return ensureClosedLonLat(cw);
};

const buildIconStyle = (iconColor, iconSize) => ({
  fontSize: PIN_SIZE * 0.65 * (iconSize || 1),
  fontWeight: 500,
  color: iconColor || "#fff",
  lineHeight: "1",
  userSelect: "none",
  pointerEvents: "none",
});

// Mirror the PIN_ANCHORS from MapLayersOverlay — "pin" tip sits at the coordinate.
const PIN_ANCHORS = {
  pin:     { x: "-50%", y: "-120.7%" }, // tip of rotated diamond
  circle:  { x: "-50%", y: "-50%"    },
  square:  { x: "-50%", y: "-50%"    },
  diamond: { x: "-50%", y: "-50%"    },
};

const buildLocationMarkerElement = (item, onClick) => {
  const format = item.format || "pin";
  const size = PIN_SIZE * (item.size || 1);
  const anchor = PIN_ANCHORS[format] || PIN_ANCHORS.circle;

  const root = document.createElement("div");
  // Anchor so the "point" of each format sits exactly at the map coordinate,
  // matching the surface-view PIN_ANCHORS behaviour.
  root.style.transform = `translate(${anchor.x}, ${anchor.y})`;
  root.style.position = "relative"; // allows label to use position:absolute
  root.style.whiteSpace = "nowrap";
  root.style.pointerEvents = "auto";
  root.style.cursor = "pointer";

  // Hover label — always built but shown only on mouseenter.
  // Also shown statically when item.showLabel is true.
  if (item.text) {
    const label = document.createElement("div");
    label.style.position = "absolute";
    label.style.bottom = "100%";
    label.style.left = "50%";
    label.style.transform = "translateX(-50%)";
    label.style.marginBottom = "2px";
    label.style.whiteSpace = "nowrap";
    label.style.fontSize = "11px";
    label.style.fontWeight = "600";
    label.style.color = "#000";
    label.style.background = "#ffffffcc";
    label.style.borderRadius = "4px";
    label.style.padding = "0 5px";
    label.style.height = "20px";
    label.style.lineHeight = "20px";
    label.style.pointerEvents = "none";
    label.style.display = item.showLabel ? "block" : "none";
    label.textContent = item.text;
    root.appendChild(label);

    if (!item.showLabel) {
      root.addEventListener("mouseenter", () => { label.style.display = "block"; });
      root.addEventListener("mouseleave", () => { label.style.display = "none"; });
    }
  }

  if (onClick) {
    root.addEventListener("click", (e) => { e.stopPropagation(); onClick(item); });
  }

  const shape = document.createElement("div");
  shape.style.width = `${size}px`;
  shape.style.height = `${size}px`;
  // Colour comes directly from the item's stored style (bgColor), matching the
  // surface view which reads item?.bgColor first.
  shape.style.background = item.bgColor || "#3498db";
  shape.style.border = "2px solid #fff";
  shape.style.boxShadow = "0 0 0 2px #000";
  shape.style.boxSizing = "border-box";
  shape.style.display = "flex";
  shape.style.alignItems = "center";
  shape.style.justifyContent = "center";

  if (format === "pin") {
    shape.style.borderRadius = "50% 50% 0 50%";
    shape.style.transform = "rotate(45deg)";
  } else if (format === "circle") {
    shape.style.borderRadius = "50%";
  } else if (format === "diamond") {
    shape.style.transform = "rotate(45deg)";
  }

  const icon = document.createElement("span");
  icon.className = `material-symbols-rounded ${item.iconFilled ? "filled-icon" : "unfilled-icon"}`;
  const iconStyles = buildIconStyle(item.iconColor, item.iconSize);
  Object.assign(icon.style, iconStyles);
  // Scale the glyph down visually without changing its layout footprint —
  // prevents the icon font-size from affecting the shape's flex dimensions.
  icon.style.transform = (format === "pin" || format === "diamond")
    ? "rotate(-45deg) scale(0.65)"
    : "scale(0.65)";
  icon.style.display = "block";
  icon.textContent = item.icon || "location_on";
  shape.appendChild(icon);
  root.appendChild(shape);

  return root;
};

export const CartographyPlanet = memo(({ layoutIndex, colors, entityId }) => {
  const hostRef = useRef(null);
  const globeRef = useRef(null);
  const tileGlobeRef = useRef(null);
  const calendarId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarId);
  const calendar = useEntitiesStore((s) => s.byId[calendarId]);
  const layoutDate = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date);
  const mapLayers = useEntitiesStore((s) => s.byId[entityId]?.data?.mapLayers || STATIC_ARRAY);
  const planetBaseImageOverride = useEntitiesStore((s) => s.byId[entityId]?.data?.planetBaseImage ?? null);
  // Note: we intentionally do NOT subscribe to the entire byId map here.
  // Entity names/colors are read from the store snapshot at markerData
  // computation time to avoid re-rendering the globe on every unrelated entity update.

  const hiddenLayerIds = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.hiddenCartographyLayerIds ?? STATIC_ARRAY);

  const [size, setSize] = useState({ width: 800, height: 600 });
  const [mapSize, setMapSize] = useState(DEFAULT_MAP_SIZE);
  const [isTileMetaLoading, setIsTileMetaLoading] = useState(false);

  const currentAbs = useMemo(() => {
    if (!calendar) return null;
    return toAbsoluteDate(calendar, {
      day: layoutDate?.day ?? 1,
      ...(layoutDate?.intercalaryId
        ? { intercalaryId: layoutDate?.intercalaryId }
        : { month: layoutDate?.month ?? 0 }),
      year: layoutDate?.year ?? 0,
    });
  }, [calendar, layoutDate]);

  const visibleLayers = useMemo(
    () => (mapLayers || []).filter((layer) => !hiddenLayerIds.includes(layer.id)),
    [mapLayers, hiddenLayerIds],
  );

  const baseImageLayer = useMemo(() => {
    return visibleLayers.find((layer) => layer.type === "image" && layer.imagePath)
      || mapLayers.find((layer) => layer.type === "image" && layer.imagePath)
      || null;
  }, [visibleLayers, mapLayers]);

  const baseImagePath = planetBaseImageOverride || baseImageLayer?.imagePath || null;

  useEffect(() => {
    if (!baseImagePath) {
      setMapSize(DEFAULT_MAP_SIZE);
      setIsTileMetaLoading(false);
      return;
    }
    let mounted = true;
    setIsTileMetaLoading(true);
    api?.tiles?.meta(baseImagePath)
      .then((res) => {
        if (!mounted) return;
        if (
          res?.ok
          && Number.isFinite(res.width)
          && Number.isFinite(res.height)
          && Number.isFinite(res.maxZoom)
        ) {
          setMapSize({ width: res.width, height: res.height, maxZoom: res.maxZoom });
        } else {
          setMapSize(DEFAULT_MAP_SIZE);
        }
        setIsTileMetaLoading(false);
      })
      .catch(() => {
        if (mounted) {
          setMapSize(DEFAULT_MAP_SIZE);
          setIsTileMetaLoading(false);
        }
      });

    return () => { mounted = false; };
  }, [baseImagePath]);

  useEffect(() => {
    if (!hostRef.current) return;
    const obs = new ResizeObserver((entries) => {
      const entry = entries?.[0];
      if (!entry?.contentRect) return;
      setSize({
        width: Math.max(1, Math.round(entry.contentRect.width)),
        height: Math.max(1, Math.round(entry.contentRect.height)),
      });
    });
    obs.observe(hostRef.current);
    return () => obs.disconnect();
  }, []);

  const regionData = useMemo(() => {
    const layers = visibleLayers.filter((layer) => layer.type === "region");
    const out = [];

    for (const layer of layers) {
      for (const raw of (layer.collection || [])) {
        const item = resolveTimestampedItem(raw, currentAbs);
        const absPts = getAbsolutePoints(item);
        if (absPts.length < 3) continue;
        const ring = ensureClosedLonLat(absPts.map((pt) => {
          const ll = xyToLatLon(pt.x, pt.y, mapSize.width, mapSize.height);
          return [ll.lon, ll.lat];
        }));
        const normalizedRing = normalizeOuterRing(ring);
        out.push({
          id: item.id,
          geometry: { type: "Polygon", coordinates: [normalizedRing] },
          fillColor: item.bgColor || layer.defaultBgColor || "#4f8cff",
          fillOpacity: item.opacity ?? layer.defaultOpacity ?? 0.35,
          borderColor: item.borderColor || layer.defaultBorderColor || "#ffffff",
          borderOpacity: item.opacity ?? layer.defaultOpacity ?? 0.8,
          name: item.name || "Region",
        });
      }
    }
    return out;
  }, [visibleLayers, mapSize.width, mapSize.height, currentAbs]);

  const roadData = useMemo(() => {
    const layers = visibleLayers.filter((layer) => layer.type === "road");
    const out = [];

    for (const layer of layers) {
      for (const raw of (layer.collection || [])) {
        const item = resolveTimestampedItem(raw, currentAbs);
        const absPts = getAbsolutePoints(item);
        if (absPts.length < 2) continue;
        out.push({
          id: item.id,
          points: absPts.map((pt) => {
            const ll = xyToLatLon(pt.x, pt.y, mapSize.width, mapSize.height);
            return { lat: ll.lat, lon: ll.lon };
          }),
          color: item.color || layer.defaultColor || "#9ec7ff",
          opacity: item.opacity ?? layer.defaultOpacity ?? 1,
          width: item.width ?? layer.defaultWidth ?? 2,
          dashArray: item.dashArray || layer.defaultDashArray || "",
        });
      }
    }

    return out;
  }, [visibleLayers, mapSize.width, mapSize.height, currentAbs]);

  const markerData = useMemo(() => {
    // Read entity data directly from store snapshot — no subscription needed for
    // look-up of names/colors, which avoids re-rendering the globe on every
    // unrelated entity update elsewhere in the app.
    const byId = useEntitiesStore.getState().byId;
    const out = [];

    for (const layer of visibleLayers) {
      if (layer.type === "location") {
        for (const raw of (layer.collection || [])) {
          const item = resolveTimestampedItem(raw, currentAbs);
          const ll = xyToLatLon(item.x, item.y, mapSize.width, mapSize.height);
          const linkedEntity = item?.entityId ? byId[item.entityId] : null;
          out.push({
            id: item.id,
            kind: "location",
            lat: ll.lat,
            lon: ll.lon,
            text: linkedEntity?.name || "Location",
            showLabel: layer.showLabels !== false,
            format: item.format || layer.defaultFormat || "pin",
            size: item.size || layer.defaultSize || 1,
            iconSize: item.iconSize || layer.defaultIconSize || 1,
            iconFilled: item.iconFilled ?? layer.defaultIconFilled ?? false,
            icon: ICON[linkedEntity?.subtype] || ICON[linkedEntity?.type] || ICON.location,
            bgColor: item.bgColor || layer.defaultBgColor || linkedEntity?.data?.color || "#3498db",
            iconColor: item.iconColor || layer.defaultIconColor || "#ffffff",
          });
        }
      }

      if (layer.type === "text") {
        for (const raw of (layer.collection || [])) {
          const item = resolveTimestampedItem(raw, currentAbs);
          const ll = xyToLatLon(item.x, item.y, mapSize.width, mapSize.height);
          out.push({
            id: item.id,
            kind: "text",
            lat: ll.lat,
            lon: ll.lon,
            text: item.text || "",
            color: item.color || layer.defaultTextColor || "#ffffff",
            fontSize: item.fontSize || layer.defaultFontSize || 14,
            fontWeight: item.fontWeight || layer.defaultFontWeight || "normal",
            fontFamily: item.fontFamily || layer.defaultFontFamily || "sans-serif",
          });
        }
      }
    }

    return out;
  }, [visibleLayers, mapSize.width, mapSize.height, currentAbs]);

  const buildTileUrl = useCallback((source, x, y, level) => {
    const encodedSource = encodeURIComponent(source);
    return `gwf-tiles://tile/${level}/${x}/${y}.webp?source=${encodedSource}`;
  }, []);

  const tiledGlobeData = useMemo(() => {
    if (!baseImagePath) return [];
    return [{
      id: `planet-base:${baseImagePath}`,
      kind: "tile-base",
      source: baseImagePath,
      maxLevel: Math.max(0, Math.round(mapSize.maxZoom ?? DEFAULT_MAP_SIZE.maxZoom)),
    }];
  }, [baseImagePath, mapSize.maxZoom]);

  const syncTileGlobePov = useCallback(() => {
    const globe = globeRef.current;
    const tiledGlobe = tileGlobeRef.current;
    if (!globe || !tiledGlobe) return;

    const camera = globe.camera?.();
    if (camera) tiledGlobe.updatePov(camera);
  }, []);

  useEffect(() => {
    const globe = globeRef.current;
    const controls = globe?.controls?.();
    if (!controls) return undefined;

    const handleChange = () => syncTileGlobePov();
    controls.addEventListener("change", handleChange);
    requestAnimationFrame(handleChange);

    return () => controls.removeEventListener("change", handleChange);
  }, [syncTileGlobePov, baseImagePath, size.width, size.height]);

  const focusMarker = useCallback((item) => {
    globeRef.current?.pointOfView({ lat: item.lat, lng: item.lon, altitude: 1.5 }, 800);
  }, []);

  const htmlElement = useCallback((item) => {
    if (item.kind === "location") {
      return buildLocationMarkerElement(item, focusMarker);
    }

    const el = document.createElement("div");
    el.style.transform = "translate(-50%, -50%)";
    el.style.whiteSpace = "nowrap";
    el.style.pointerEvents = "none";
    el.style.color = item.color;
    el.style.fontSize = `${item.fontSize}px`;
    el.style.fontWeight = String(item.fontWeight);
    el.style.fontFamily = item.fontFamily;
    el.style.textShadow = "0 1px 2px rgba(0,0,0,0.8)";
    el.textContent = item.text;
    return el;
  }, [focusMarker]);

  const customThreeObject = useCallback((d) => {
    const globe = new ThreeSlippyMapGlobe(GLOBE_RADIUS, {
      tileUrl: (x, y, level) => buildTileUrl(d.source, x, y, level),
      minLevel: 0,
      maxLevel: d.maxLevel,
      mercatorProjection: false,
    });
    tileGlobeRef.current = globe;
    requestAnimationFrame(() => syncTileGlobePov());
    return globe;
  }, [buildTileUrl, syncTileGlobePov]);

  const customThreeObjectUpdate = useCallback((obj, d) => {
    obj.tileUrl = (x, y, level) => buildTileUrl(d.source, x, y, level);
    obj.minLevel = 0;
    obj.maxLevel = d.maxLevel;
    obj.clearTiles();
    tileGlobeRef.current = obj;
    syncTileGlobePov();
  }, [buildTileUrl, syncTileGlobePov]);

  if (!baseImagePath) {
    return (
      <Column style={{ flexGrow: 1, alignItems: "center", justifyContent: "center" }}>
        <span style={{ color: colors?.text3 }}>Planet view needs a base image. Set one in Planet Settings or add a visible Image layer.</span>
      </Column>
    );
  }

  return (
    <div ref={hostRef} style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      {isTileMetaLoading && (
        <div style={{ position: "absolute", top: 10, left: 10, zIndex: 2, color: colors?.text3, fontSize: "0.85em" }}>
          Loading globe tiles…
        </div>
      )}

      <Globe
        ref={globeRef}
        width={size.width}
        height={size.height}
        backgroundColor="rgba(0,0,0,0)"
        showGlobe={false}
        showAtmosphere={true}
        atmosphereAltitude={0.17}
        atmosphereColor="#9bc7ff"
        customLayerData={tiledGlobeData}
        customThreeObject={customThreeObject}
        customThreeObjectUpdate={customThreeObjectUpdate}
        pointerEventsFilter={(obj, data) => data?.kind !== "tile-base"}
        polygonsData={regionData}
        polygonCapColor={(d) => withAlpha(d.fillColor, (d.fillOpacity ?? 0.3) * 0.7, "#4f8cff")}
        polygonSideColor={() => "rgba(0,0,0,0.15)"}
        polygonStrokeColor={(d) => withAlpha(d.borderColor, d.borderOpacity ?? 0.8, "#ffffff")}
        polygonAltitude={() => 0.0025}
        polygonsTransitionDuration={0}
        pathsData={roadData}
        pathPoints={(d) => d.points}
        pathPointLat={(p) => p.lat}
        pathPointLng={(p) => p.lon}
        pathColor={(d) => withAlpha(d.color, d.opacity ?? 1, "#9ec7ff")}
        pathStroke={(d) => Math.max(0.2, Number(d.width || 2) * 0.5)}
        pathAltitude={0}
        pathDashLength={(d) => {
          const raw = String(d.dashArray || "").trim();
          if (!raw) return 0;
          const [on] = raw.split(/[\s,]+/).map((n) => Number(n));
          return Number.isFinite(on) && on > 0 ? clamp(on / 120, 0.01, 0.5) : 0;
        }}
        pathDashGap={(d) => {
          const raw = String(d.dashArray || "").trim();
          if (!raw) return 0;
          const [, off] = raw.split(/[\s,]+/).map((n) => Number(n));
          return Number.isFinite(off) && off > 0 ? clamp(off / 120, 0.01, 0.5) : 0;
        }}
        pathTransitionDuration={0}
        htmlElementsData={markerData}
        htmlLat={(d) => d.lat}
        htmlLng={(d) => d.lon}
        htmlAltitude={0}
        htmlElement={htmlElement}
      />
    </div>
  );
});
