import React, { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { MenuSection, MenuOption } from "./MenuComponents";
import { Column, Row } from "../common/dom";
import { useDocumentsStore } from "../stores/useDocumentsStore";
import { useEntitiesStore } from "../stores/useEntitiesStore";


export const DocumentSelectionMenu = ({ menu, onClose, colors }) => {
  const docsById = useDocumentsStore((s) => s.byId);
  const allDocIds = useDocumentsStore((s) => s.allIds);
  const entitiesById = useEntitiesStore((s) => s.byId);

  const [searchString, setSearchString] = useState("");
  const wrapperRef = useRef(null);

  useEffect(() => {
    wrapperRef.current?.focus();
  }, []);

  const baseCollection = useMemo(() => {
    const docs = allDocIds
      .map((id) => docsById[id])
      .filter(Boolean)
      .filter((d) => !d.deleted_at);

    // Enrich with parent entity name for display / filtering
    return docs
      .map((d) => {
        const parentEntity = entitiesById[d.parent_id];
        return {
          ...d,
          parentName: parentEntity?.name || "",
        };
      })
      .sort((a, b) => (a.title || "").localeCompare(b.title || ""));
  }, [allDocIds, docsById, entitiesById]);

  const searchLower = searchString.trim().toLowerCase();

  const collection = useMemo(() => {
    if (!searchLower) return baseCollection.slice(0, 50);
    return baseCollection
      .filter(
        (d) =>
          (d.title ?? "").toLowerCase().includes(searchLower) ||
          (d.parentName ?? "").toLowerCase().includes(searchLower)
      )
      .slice(0, 50);
  }, [baseCollection, searchLower]);

  const handleSelect = useCallback(
    (e, doc) => {
      e.stopPropagation();
      menu?.onSelectDocument?.(doc);
      onClose();
    },
    [menu, onClose]
  );

  const handleKeyDown = useCallback(
    (e) => {
      if (e.target !== e.currentTarget) return;

      if (e.key === "Escape") {
        if (searchString) setSearchString("");
        else {
          menu?.onCancel?.();
          onClose?.();
        }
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
        const first = collection[0];
        if (first) {
          menu?.onSelectDocument?.(first);
          onClose();
        }
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        setSearchString((s) => (s + e.key).slice(0, 64));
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
      style={{ outline: "none", minWidth: 200 }}
    >
      {menu?.onRemove && (
        <MenuSection colors={colors} bg={colors?.bg2}>
          <MenuOption
            label="Remove"
            icon="delete"
            action={() => {
              menu?.onRemove?.();
              onClose();
            }}
            colors={colors}
            color={colors?.red}
          />
        </MenuSection>
      )}

      {searchLower ? (
        <Row style={{ padding: 5, color: colors?.text_dark, background: colors?.bg2 }}>
          Search:{" "}
          <span style={{ color: colors?.text ?? "#fff", marginLeft: 10 }}>
            {searchString}
          </span>
        </Row>
      ) : null}

      <MenuSection colors={colors}>
        {collection.map((item, i) => (
          <MenuOption
            key={"doc-select-" + item.id}
            index={i}
            colors={colors}
            label={renderHighlightedLabel(item.title || "Untitled")}
            description={item.parentName ? renderHighlightedLabel(item.parentName) : undefined}
            icon="description"
            action={(e) => handleSelect(e, item)}
          />
        ))}
        {collection.length === 0 && (
          <i style={{ fontSize: "0.8em", color: colors?.text_dark, margin: "auto", padding: 8 }}>
            No documents found
          </i>
        )}
      </MenuSection>

      {baseCollection?.length > 50 && (
        <MenuSection colors={colors}>
          <i style={{ fontSize: "0.8em", color: colors?.text_dark, margin: "auto" }}>
            Showing first 50 results...
          </i>
        </MenuSection>
      )}
    </Column>
  );
};
