// src/renderer/ui/MenuLayer.jsx
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMenuStore } from "../stores/useMenuStore";
import { EntityCreationMenu } from "./EntityCreationMenu";
import { useUIState } from "../stores/useStateStore";
import { FontSelectionMenu } from "./FontSelectionMenu";
import { DeleteEnityMenu, EntityMenu } from "./EntityMenu";
import { HardDeleteEntityMenu } from "./HardDeleteEntityMenu";
import { RelationTypeSelectionMenu } from "./RelationSelectionMenu";
import { DeleteRelationMenu, RelationMenu } from "./RelationMenu";
import { HardDeleteRelationMenu } from "./HardDeleteRelationMenu";
import { HardDeleteDocumentMenu } from "./HardDeleteDocumentMenu";
import { EntitySelectionMenu } from "./EntitySelectionMenu";
import { WorkspaceSelectionMenu } from "./WorkspaceSelectionMenu";
import { CustomMenu } from "./CustomMenu";
import { PresenceMenu } from "./PresenceMenu";
import { ThemeSelectionMenu } from "./ThemeSelectionMenu";
import { ColorSelectionMenu } from "./ColorSelectionMenu";
import { DocSectionOptionsMenu } from "./DocSectionOptionsMenu";
import { SectionStyleMenu } from "./SectionStyleMenu";
import { CardStyleMenu } from "./CardStyleMenu";
import { SelectionMenu } from "./SelectionMenu";
import { CalendarAdjustmentsMenu } from "./CalendarAdjustmentsMenu";
import { CalendarPhasesMenu } from "./CalendarPhasesMenu";
import { ConfirmationMenu } from "./ConfirmationMenu";
import { LinkInputMenu } from "./LinkInputMenu";
import { CustomIconMenu } from "./CustomIconMenu";
import { TimelineGroupMenu } from "./TimelineGroupMenu";
import { DocumentSelectionMenu } from "./DocumentSelectionMenu";
import { AIModelPickerMenu } from "./AIModelPickerMenu";
import { AIContextInclusionsMenu } from "./AIContextInclusionsMenu";
import { motion } from 'motion/react';




const VIEWPORT_PAD = 8;

function getAnchorPoint(menu) {
  // Prefer explicit click point
  if (menu?.position?.x != null && menu?.position?.y != null) {
    return { x: menu.position.x, y: menu.position.y };
  }

  // Fallback to rect (use left/top as "point")
  if (menu?.anchorRect) {
    return { x: menu.anchorRect.left, y: menu.anchorRect.top };
  }

  return { x: 20, y: 20 };
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function MenuCard({ index, menu, onCloseGroup, colors }) {
  const ref = useRef(null);

  // final computed position
  const [pos, setPos] = useState(() => {
    const a = getAnchorPoint(menu);
    return { left: a.x, top: a.y, origin: "top left" };
  });

  // measure and update after mount + whenever menu changes
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const { innerWidth: vw, innerHeight: vh } = window;
    const rect = el.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    const a = getAnchorPoint(menu);

    // Decide alignment based on which half of the screen the anchor is in
    const anchorRight = a.x > vw / 2;     // if true, align menu's right edge to anchor x
    const anchorBottom = a.y > vh / 2;    // if true, align menu's bottom edge to anchor y

    // Initial placement (before clamping)
    let left = anchorRight ? a.x - w : a.x;
    let top = anchorBottom ? a.y - h : a.y;

    // Apply any optional offsets you already support (still works)
    left += menu?.offsetX || 0;
    top += menu?.offsetY || 0;

    // Clamp to keep fully visible
    left = clamp(left, VIEWPORT_PAD, vw - w - VIEWPORT_PAD);
    top = clamp(top, VIEWPORT_PAD, vh - h - VIEWPORT_PAD);

    const origin = `${anchorBottom ? "bottom" : "top"} ${anchorRight ? "right" : "left"}`;

    setPos({ left, top, origin });
  }, [
    menu?.id,
    menu?.type,
    menu?.position?.x,
    menu?.position?.y,
    menu?.anchorRect?.left,
    menu?.anchorRect?.top,
    menu?.offsetX,
    menu?.offsetY,
  ]);

  const style = useMemo(() => ({
    position: "fixed",
    left: pos.left,
    top: pos.top,
    transformOrigin: pos.origin,
    background: colors?.bg1 || colors?.bg,
    border: `1px solid ${colors?.bg3}`,
    borderRadius: 8,
    maxHeight: "80vh",
    overflow: "auto",
    display: "flex",
    flexDirection: "column",
    userSelect: 'none',
    boxShadow: `0 8px 24px rgba(0,0,0,0.35), 0 2px 6px rgba(0,0,0,0.2)`,
  }), [pos, colors]);

  return (
    <motion.div
      ref={ref}
      style={style}
      initial={{ opacity: 0, scale: 0.94, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, y: -4 }}
      transition={{ type: "spring", stiffness: 420, damping: 30, delay: index * 0.04 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {menu?.type === 'confirmation-menu' && <ConfirmationMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'custom-menu' && <CustomMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'presence-menu' && <PresenceMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "font-selection" && <FontSelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === "entity-create" && <EntityCreationMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "entity-menu" && <EntityMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "relation-menu" && <RelationMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === "delete-entity-menu" && <DeleteEnityMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "delete-relation-menu" && <DeleteRelationMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "hard-delete-entity-menu" && <HardDeleteEntityMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "hard-delete-relation-menu" && <HardDeleteRelationMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "hard-delete-document-menu" && <HardDeleteDocumentMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === "relation-type-select-menu" && <RelationTypeSelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === "select-entity-menu" && <EntitySelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === 'select-workspace-menu' && <WorkspaceSelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === 'select-document-menu' && <DocumentSelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === 'theme-selection-menu' && <ThemeSelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'color-selection-menu' && <ColorSelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === 'doc-section-options-menu' && <DocSectionOptionsMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'section-style-menu' && <SectionStyleMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'card-style-menu' && <CardStyleMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'selection-menu' && <SelectionMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === 'calendar-adjustments-menu' && <CalendarAdjustmentsMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'calendar-phases-menu' && <CalendarPhasesMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'link-input-menu' && <LinkInputMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === 'custom-icon-menu' && <CustomIconMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'timeline-group-menu' && <TimelineGroupMenu menu={menu} colors={colors} onClose={onCloseGroup} />}

      {menu?.type === 'ai-model-picker' && <AIModelPickerMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
      {menu?.type === 'ai-context-inclusions-menu' && <AIContextInclusionsMenu menu={menu} colors={colors} onClose={onCloseGroup} />}
    </motion.div>
  );
}






export default function MenuLayer({ colors }) {
  const groups = useMenuStore((s) => s.groups);
  const closeAll = useMenuStore((s) => s.closeAll);
  const closeGroup = useMenuStore((s) => s.closeGroup);
  const ui = useUIState();

  const openGroups = useMemo(() => Object.entries(groups), [groups]);

  useEffect(() => {
    if (!openGroups.length) return;

    const onKey = (e) => {
      if (e.key === "Escape") closeAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openGroups.length, closeAll]);

  const root = document.getElementById("menu-root");


  const handleCancel = useCallback(() => {
    requestAnimationFrame(() => {
      for (const [groupKey, group] of openGroups) {
        group?.stack?.forEach((menu) => {
          // Only call onClose — calling onCancel AND onClose causes duplicate
          // state updates when both callbacks modify the same store.
          menu?.onClose?.();
        })
      };
      closeAll();
    });
  }, [closeAll, openGroups]);
  
  if (!root || !openGroups.length) return null;

  return createPortal(
    <motion.div
      initial={{opacity: 0, x: 10}}
      animate={{opacity: 1, x: 0}}
      exit={{opacity: 0, x: 10}}
      transition={{duration: 0.2}}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        pointerEvents: "auto",
        fontFamily: ui?.fontFamily || 'Rajdhani',
        color: colors?.text
      }}
      onMouseDown={handleCancel} // click outside closes everything
    >
      {/* Render all groups */}
      {openGroups.map(([groupKey, group], i) => {
        const startIndex = openGroups.slice(0, i).reduce((sum, [, g]) => sum + g.stack.length, 0);
        return (
        <React.Fragment key={groupKey}>
          {group.stack.map((menu, j) => (
            <MenuCard
              key={menu.id}
              index={startIndex + j} // flattened index across all groups and stacks
              menu={menu}
              onCloseGroup={() => closeGroup(groupKey)}
              colors={colors}
            />
          ))}
        </React.Fragment>
        );
      })}
    </motion.div>,
    root
  );
}
