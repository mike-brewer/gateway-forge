import React, { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { MenuSection, MenuOption } from "./MenuComponents"; // adjust
import { Column, Row } from "../common/dom";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { motion } from 'motion/react';






export const EntitySelectionMenu = ({ menu, onClose, colors }) => {
  const byId = useEntitiesStore((s) => s.byId);
  const allIds = useEntitiesStore((s) => s.allIds);

  const [searchString, setSearchString] = useState("");
  const wrapperRef = useRef(null);

  // Focus so keydown works immediately
  useEffect(() => {
    wrapperRef.current?.focus();
  }, []);

  const baseCollection = useMemo(() => {
    let idArr = menu?.entityIds || allIds;
    if (!idArr || idArr.length === 0) return [];
    const collection = idArr
      .map((id) => byId[id])
      .filter(Boolean)
      .filter((ent) => !ent.deleted_at);

    if (!menu?.forceOrder) {
        collection.sort((a, b) => a.name.localeCompare(b.name));
    };
    return collection;
  }, [allIds, byId, menu?.entityIds, menu?.forceOrder]);

  const searchLower = searchString.trim().toLowerCase();

  const collection = useMemo(() => {
    // want to limit to 50 results to avoid overwhelming the renderer
    if (!searchLower) return baseCollection.slice(0, 50);
    return baseCollection.filter((ent) =>
      (ent.name ?? "").toLowerCase().includes(searchLower)
    ).slice(0, 50);
  }, [baseCollection, searchLower]);

  const handleSelect = useCallback(
    (e, entity) => {
      e.stopPropagation();
      menu?.onSelectEntity?.(entity);
      onClose();
    },
    [menu, onClose]
  );

  const handleKeyDown = useCallback(
    (e) => {
      // let inputs/etc handle their own keys if you add them later
      if (e.target !== e.currentTarget) return;

      // Close / clear behavior
      if (e.key === "Escape") {
        if (searchString) setSearchString("");
        else onClose?.();
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (e.key === "Backspace") {
        setSearchString((s) => s.slice(0, -1));
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (e.key === "Enter") {
        // optional: pick first match
        const first = collection[0];
        if (first) {
          menu.onSelectEntity(first);
          onClose();
        }
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // Append printable characters (letters/numbers/punct/space)
      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setSearchString((s) => (s + e.key).slice(0, 64)); // cap length
        e.preventDefault();
        e.stopPropagation();
      }
    },
    [collection, menu, onClose, searchString]
  );

  const renderHighlightedLabel = useCallback(
    (label) => {
      if (!searchLower) return label;

      const text = String(label ?? "");
      const lower = text.toLowerCase();
      const idx = lower.indexOf(searchLower);
      if (idx === -1) return text;

      const before = text.slice(0, idx);
      const match = text.slice(idx, idx + searchLower.length);
      const after = text.slice(idx + searchLower.length);

      return (
        <>
          {before}
          <span
            style={{
              background: colors?.blue ?? "#3b82f6",
              color: colors?.bg ?? "#fff",
              borderRadius: 4,
              padding: "0 3px",
            }}
          >
            {match}
          </span>
          {after}
        </>
      );
    },
    [searchLower, colors]
  );

  return (
    <Column
      ref={wrapperRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      style={{ outline: "none" }}
    >

      {menu?.onRemove && <MenuSection colors={colors} bg={colors?.bg2}>
          <MenuOption label='Remove' icon='delete' action={() => { menu?.onRemove?.(); onClose(); }} colors={colors} color={colors?.red} />
      </MenuSection>}
      
      {/* Optional: show what you're typing */}
      {searchLower ? (
        <Row style={{ padding: 5, color: colors?.text_dark, background: colors?.bg2 }}>
          Search: <span style={{ color: colors?.text ?? "#fff", marginLeft: 10 }}>{searchString}</span>
        </Row>
      ) : null}

      <MenuSection colors={colors}>
        {collection.map((item, i) => (
          <MenuOption
            key={"entity-select-" + item.id}
            index={i}
            colors={colors}
            label={renderHighlightedLabel(item.name)}
            icon={item?.subtype || item?.type}
            action={(e) => handleSelect(e, item)}
          />
        ))}
      </MenuSection>

      {baseCollection?.length > 50 && <MenuSection colors={colors}>
        <i style={{ fontSize: '0.8em', color: colors?.text_dark, margin: 'auto' }}>Showing first 50 results...</i>
      </MenuSection>}
    
    </Column>
  );
};
