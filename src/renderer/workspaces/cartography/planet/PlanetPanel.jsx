import { useCallback, useState } from "react";
import { Column, Icon, Row } from "../../../common/dom";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useImage } from "../../../utils/hooks/useImage";

const api = window.api;

/* ─── Collapsible section — mirrors SystemPanel ──────────────── */

const Section = ({ icon, label, colors, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Column style={{ borderBottom: `2px solid ${colors?.bg}` }}>
      <Row
        style={{
          position: "sticky",
          top: 0,
          padding: "5px 10px",
          alignItems: "center",
          background: open ? colors?.bg3 : colors?.bg2,
          gap: 10,
          cursor: "pointer",
          transition: "color 0.2s, background 0.2s",
        }}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon value={icon} size="1.2em" fillOnHover selected={open} />
        <div style={{ fontWeight: open ? "bold" : "normal", color: open ? colors?.text : colors?.text_dark }}>
          {label}
        </div>
      </Row>
      {open ? children : null}
    </Column>
  );
};

/* ─── Base image drop zone ───────────────────────────────────── */

const BaseImageField = ({ entityId, colors }) => {
  const planetBaseImage = useEntitiesStore((s) => s.byId[entityId]?.data?.planetBaseImage ?? null);
  const imgData = useImage(planetBaseImage);
  const [draggingOver, setDraggingOver] = useState(false);

  const updatePlanetBaseImage = useCallback((path) => {
    const currentData = useEntitiesStore.getState().byId[entityId]?.data || {};
    useEntitiesStore.getState().update(entityId, {
      data: { ...currentData, planetBaseImage: path || null },
    });
  }, [entityId]);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDraggingOver(false);
    const relFile = e.dataTransfer.getData("application/file-path");
    const fileKind = e.dataTransfer.getData("application/file-kind");
    if (fileKind !== "image" || !relFile) return;
    updatePlanetBaseImage(relFile);
  }, [updatePlanetBaseImage]);

  const handleClearCache = useCallback(() => {
    if (planetBaseImage) {
      api?.tiles?.invalidate(planetBaseImage);
      window.dispatchEvent(new CustomEvent("tiles:invalidate", { detail: { relFiles: planetBaseImage } }));
    }
  }, [planetBaseImage]);

  return (
    <Column style={{ padding: 5, gap: 6 }}>
      <Column
        onDragEnter={() => setDraggingOver(true)}
        onDragLeave={() => setDraggingOver(false)}
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
      >
        {imgData?.src ? (
          <Column style={{ gap: 6, padding: "0 5px" }}>
            <img
              src={imgData.src}
              alt="Planet base"
              title="Drag + Drop to replace"
              style={{ width: "100%", borderRadius: 4, display: "block" }}
            />
            <Column style={{ gap: 4, justifyContent: "flex-end" }}>
              <Icon
                value="clear"
                label="Clear Cache"
                size="1em"
                hvBg={colors?.bg3}
                onClick={handleClearCache}
                style={{ padding: 4, borderRadius: 4 }}
                bg={colors?.bg2}
              />
              <Icon
                value="delete"
                label="Remove Override"
                size="1em"
                hvBg={colors?.bg3}
                onClick={() => updatePlanetBaseImage(null)}
                style={{ padding: 4, borderRadius: 4 }}
                bg={colors?.bg2}
              />
            </Column>
          </Column>
        ) : (
          <Row
            style={{
              margin: "0 5px",
              borderRadius: 5,
              border: `2px dashed ${draggingOver ? colors?.text : colors?.bg3}`,
              color: draggingOver ? colors?.text : colors?.text_dark,
              justifyContent: "center",
              padding: 14,
              background: draggingOver ? colors?.bg2 : "transparent",
              transition: "border 0.15s, color 0.15s, background 0.15s",
              fontSize: "0.85em",
              cursor: "default",
              userSelect: "none",
            }}
          >
            Drag + Drop Image
          </Row>
        )}
      </Column>

      {!planetBaseImage && (
        <div style={{ fontSize: "0.8em", color: colors?.text_dark, opacity: 0.6, padding: "0 5px", lineHeight: 1.4 }}>
          Inheriting from first visible image layer.
        </div>
      )}
    </Column>
  );
};

/* ─── Panel root ─────────────────────────────────────────────── */

export const PlanetPanel = ({ entityId, colors }) => {
  return (
    <Column
      style={{
        width: 220,
        flexShrink: 0,
        background: colors?.bg1,
        borderRight: `1px solid ${colors?.bg}`,
        borderTop: `2px solid ${colors?.bg}`,
        overflow: "hidden auto",
        scrollbarWidth: "thin",
        fontSize: "0.92em",
        color: colors?.text,
      }}
    >
      <Section icon="image" label="Base Image" colors={colors} defaultOpen={true}>
        <BaseImageField entityId={entityId} colors={colors} />
      </Section>
    </Column>
  );
};
