import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { useThemeStore } from "../../stores/useThemeStore";
import { useTypesStore } from "../../stores/useTypesStore";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { Input } from "../../common/input";
import { chipStyle, labelStyle, rowCenterStyle, sectionStyle, ToggleRow } from "./utils";
import { capitalize } from "../../utils/helpers";




// ─── Chips ───────────────────────────────────────────────────────────

const EntityChip = ({ entity, colors, onRemove }) => (
  <Row style={chipStyle(colors)}>
    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>
      {entity?.name || 'Unknown'}
    </div>
    <Icon value='close' size='0.8em' hvColor={colors?.red} onClick={(e) => { e.stopPropagation(); onRemove(entity.id); }} />
  </Row>
);

const LabelChip = ({ id, label, colors, onRemove }) => (
  <Row style={chipStyle(colors)}>
    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>
      {label}
    </div>
    <Icon value='close' size='0.8em' hvColor={colors?.red} onClick={(e) => { e.stopPropagation(); onRemove(id); }} />
  </Row>
);











export const ExportPanel = ({ colors }) => {
  const [moduleName, setModuleName] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [includeNested, setIncludeNested] = useState(true);
  const [includeRelations, setIncludeRelations] = useState(true);
  const [includeRelated, setIncludeRelated] = useState(false);
  const [includeDocuments, setIncludeDocuments] = useState(true);
  const [includeFiles, setIncludeFiles] = useState(true);
  const [selectedThemeIds, setSelectedThemeIds] = useState([]);
  const [selectedEntityTypeIds, setSelectedEntityTypeIds] = useState([]);
  const [selectedRelationTypeIds, setSelectedRelationTypeIds] = useState([]);
  const [preview, setPreview] = useState(null);
  const [exporting, setExporting] = useState(false);

  const entityById = useEntitiesStore((s) => s.byId);
  const openMenu = useMenuStore.getState().openRoot;
  const notify = useNotificationStore((s) => s.notify);

  const allThemes = useThemeStore((s) => s.themes);
  const customThemes = useMemo(() => (allThemes || []).filter((t) => !t.buildIn), [allThemes]);

  const allTypes = useTypesStore((s) => s.types);
  const entityTypeIds = useMemo(() => Object.keys(allTypes?.entity || {}), [allTypes]);
  const relationTypeIds = useMemo(() => Object.keys(allTypes?.relation || {}), [allTypes]);

  // Refs so that menu action closures always see the latest selections
  const selectedEntityTypeIdsRef = useRef(selectedEntityTypeIds);
  const selectedRelationTypeIdsRef = useRef(selectedRelationTypeIds);
  const entityTypeIdsRef = useRef(entityTypeIds);
  const relationTypeIdsRef = useRef(relationTypeIds);
  useEffect(() => { selectedEntityTypeIdsRef.current = selectedEntityTypeIds; }, [selectedEntityTypeIds]);
  useEffect(() => { selectedRelationTypeIdsRef.current = selectedRelationTypeIds; }, [selectedRelationTypeIds]);
  useEffect(() => { entityTypeIdsRef.current = entityTypeIds; }, [entityTypeIds]);
  useEffect(() => { relationTypeIdsRef.current = relationTypeIds; }, [relationTypeIds]);

  const removeTheme = useCallback((id) => {
    setSelectedThemeIds((prev) => prev.filter((x) => x !== id));
    setPreview(null);
  }, []);

  const removeEntityType = useCallback((id) => {
    setSelectedEntityTypeIds((prev) => prev.filter((x) => x !== id));
    setPreview(null);
  }, []);

  const removeRelationType = useCallback((id) => {
    setSelectedRelationTypeIds((prev) => prev.filter((x) => x !== id));
    setPreview(null);
  }, []);

  const openThemeSelector = useCallback((e) => {
    const unselected = customThemes.filter((t) => !selectedThemeIds.includes(t.id));
    if (!unselected.length) return;
    openMenu('custom-menu', {
      type: 'custom-menu',
      position: { x: e.clientX, y: e.clientY },
      anchorRect: e.target.getBoundingClientRect(),
      sections: [{
        bottomBorder: false,
        options: unselected.map((t) => ({
          label: t.name,
          action: () => {
            setSelectedThemeIds((prev) => prev.includes(t.id) ? prev : [...prev, t.id]);
            setPreview(null);
          },
        })),
      }],
    });
  }, [openMenu, customThemes, selectedThemeIds]);

  const openTypeSelector = useCallback((e) => {
    const anchor = { position: { x: e.clientX, y: e.clientY }, anchorRect: e.target.getBoundingClientRect() };

    const buildAndOpen = (pos) => {
      const curEntity = selectedEntityTypeIdsRef.current;
      const curRelation = selectedRelationTypeIdsRef.current;
      const unselectedEntity = entityTypeIdsRef.current.filter((id) => !curEntity.includes(id));
      const unselectedRelation = relationTypeIdsRef.current.filter((id) => !curRelation.includes(id));
      if (!unselectedEntity.length && !unselectedRelation.length) return;
      const sections = [];
      if (unselectedEntity.length) {
        sections.push({
          label: 'Entity types',
          bottomBorder: unselectedRelation.length > 0,
          options: unselectedEntity.map((tid) => ({
            label: capitalize(tid),
            action: () => {
              setSelectedEntityTypeIds((prev) => {
                const next = prev.includes(tid) ? prev : [...prev, tid];
                selectedEntityTypeIdsRef.current = next;
                return next;
              });
              setPreview(null);
              requestAnimationFrame(() => buildAndOpen(pos));
            },
          })),
        });
      }
      if (unselectedRelation.length) {
        sections.push({
          label: 'Relation types',
          bottomBorder: false,
          options: unselectedRelation.map((tid) => ({
            label: capitalize(tid),
            action: () => {
              setSelectedRelationTypeIds((prev) => {
                const next = prev.includes(tid) ? prev : [...prev, tid];
                selectedRelationTypeIdsRef.current = next;
                return next;
              });
              setPreview(null);
              requestAnimationFrame(() => buildAndOpen(pos));
            },
          })),
        });
      }
      openMenu('custom-menu', { type: 'custom-menu', ...pos, sections });
    };

    buildAndOpen(anchor);
  }, [openMenu]);


  const selectedEntities = useMemo(
    () => selectedIds.map((id) => entityById[id]).filter(Boolean),
    [selectedIds, entityById]
  );


  const openEntitySelector = useCallback((e) => {
    openMenu('entity-selection-menu', {
      type: 'select-entity-menu',
      position: { x: e.clientX, y: e.clientY },
      anchorRect: e.target.getBoundingClientRect(),
      onSelectEntity: (entity) => {
        setSelectedIds((prev) =>
          prev.includes(entity.id) ? prev : [...prev, entity.id]
        );
      },
    });
  }, [openMenu]);


  const removeEntity = useCallback((id) => {
    setSelectedIds((prev) => prev.filter((eid) => eid !== id));
    setPreview(null);
  }, []);


  const opts = useMemo(() => ({
    entityIds: selectedIds,
    includeNested,
    includeRelations,
    includeRelated,
    includeDocuments,
    includeFiles,
    themeIds: selectedThemeIds,
    typeIds: { entity: selectedEntityTypeIds, relation: selectedRelationTypeIds },
  }), [selectedIds, includeNested, includeRelations, includeRelated, includeDocuments, includeFiles, selectedThemeIds, selectedEntityTypeIds, selectedRelationTypeIds]);


  const handlePreview = useCallback(async () => {
    if (!selectedIds.length) return;
    try {
      const result = await window.api.module.preview(opts);
      setPreview(result);
    } catch (err) {
      console.error('Module preview error:', err);
      notify({ type: 'error', message: 'Failed to generate module preview' });
    }
  }, [opts, selectedIds, notify]);


  const handleExport = useCallback(async () => {
    if (!selectedIds.length) return;
    setExporting(true);
    try {
      const result = await window.api.module.exportModule(
        moduleName || 'Untitled Module',
        opts
      );
      if (result?.ok) {
        const entityCount = preview?.entityCount || 0;
        const relationCount = preview?.relationCount || 0;
        const documentCount = preview?.documentCount || 0;
        const themeCount = preview?.themeCount || 0;
        const typeCount = (preview?.entityTypeCount || 0) + (preview?.relationTypeCount || 0);
        const parts = [`${entityCount} entities`, `${relationCount} relations`, `${documentCount} documents`];
        if (themeCount) parts.push(`${themeCount} themes`);
        if (typeCount) parts.push(`${typeCount} types`);
        notify({ 
          type: 'success', 
          message: `Exported module "${moduleName || 'Untitled Module'}" with ${parts.join(', ')}` 
        });
        setPreview(null);
        setSelectedIds([]);
        setModuleName('');
        setSelectedThemeIds([]);
        setSelectedEntityTypeIds([]);
        setSelectedRelationTypeIds([]);
      } else {
        notify({ type: 'error', message: 'Failed to export module' });
      }
    } catch (err) {
      console.error('Module export error:', err);
      notify({ type: 'error', message: 'Failed to export module' });
    } finally {
      setExporting(false);
    }
  }, [moduleName, opts, selectedIds, preview, notify]);


  const divider = useMemo(() => (
    <div style={{ borderTop: `2px solid ${colors?.bg}`, width: '100%' }} />
  ), [colors?.bg]);


  return (
    <Column style={{ gap: 2, overflow: 'auto', flexGrow: 1 }}>
      
      {/* Module Name */}
      <Column style={sectionStyle}>
        <div style={labelStyle}>Module Name</div>
        <Input
          value={moduleName}
          onChange={setModuleName}
          placeholder='My Module'
        />
      </Column>

      {divider}

      {/* Entity Selection */}
      <Column style={sectionStyle}>
        <Row style={rowCenterStyle}>
          <div style={labelStyle}>Entities</div>
          <GSpacer />
          <Icon value='add' size='1.1em' hvBg={colors?.bg3} hvColor={colors?.green}
            onClick={openEntitySelector} style={{ padding: 3, borderRadius: 4 }} />
        </Row>

        {selectedEntities.length === 0 && (
          <div style={{ fontSize: '0.8em', opacity: 0.4, padding: '4px 0' }}>
            No entities selected
          </div>
        )}

        <Row style={{ flexWrap: 'wrap', gap: 4 }}>
          {selectedEntities.map((ent) => (
            <EntityChip key={ent.id} entity={ent} colors={colors} onRemove={removeEntity} />
          ))}
        </Row>
      </Column>

      {divider}

      {/* Themes */}
      {customThemes.length > 0 && (
        <>
          <Column style={sectionStyle}>
            <Row style={rowCenterStyle}>
              <div style={labelStyle}>Themes</div>
              <GSpacer />
              <Icon value='add' size='1.1em' hvBg={colors?.bg3} hvColor={colors?.green}
                onClick={openThemeSelector} style={{ padding: 3, borderRadius: 4 }}
                style2={{ opacity: customThemes.length === selectedThemeIds.length ? 0.3 : 1 }} />
            </Row>
            {selectedThemeIds.length === 0 && (
              <div style={{ fontSize: '0.8em', opacity: 0.4, padding: '4px 0' }}>No themes selected</div>
            )}
            <Row style={{ flexWrap: 'wrap', gap: 4 }}>
              {selectedThemeIds.map((id) => {
                const theme = customThemes.find((t) => t.id === id);
                return theme ? (
                  <LabelChip key={id} label={theme.name} colors={colors} onRemove={() => removeTheme(id)} />
                ) : null;
              })}
            </Row>
          </Column>
          {divider}
        </>
      )}

      {/* Types */}
      {(entityTypeIds.length > 0 || relationTypeIds.length > 0) && (
        <>
          <Column style={sectionStyle}>
            <Row style={rowCenterStyle}>
              <div style={labelStyle}>Types</div>
              <GSpacer />
              <Icon value='add' size='1.1em' hvBg={colors?.bg3} hvColor={colors?.green}
                onClick={openTypeSelector} style={{ padding: 3, borderRadius: 4 }} />
            </Row>
            {selectedEntityTypeIds.length === 0 && selectedRelationTypeIds.length === 0 && (
              <div style={{ fontSize: '0.8em', opacity: 0.4, padding: '4px 0' }}>No types selected</div>
            )}
            <Row style={{ flexWrap: 'wrap', gap: 4 }}>
              {selectedEntityTypeIds.map((tid) => (
                <LabelChip key={`e:${tid}`} id={tid} label={capitalize(tid)} colors={colors} onRemove={removeEntityType} />
              ))}
              {selectedRelationTypeIds.map((tid) => (
                <LabelChip key={`r:${tid}`} id={tid} label={capitalize(tid)} colors={colors} onRemove={removeRelationType} />
              ))}
            </Row>
          </Column>
          {divider}
        </>
      )}

      {/* Options */}
      <Column style={{ ...sectionStyle, gap: 8 }}>
        <div style={labelStyle}>Options</div>

        <ToggleRow label='Include contained entities' value={includeNested}
          onToggle={() => { setIncludeNested((v) => !v); setPreview(null); }} colors={colors} />

        <ToggleRow label='Include relations' value={includeRelations}
          onToggle={() => { setIncludeRelations((v) => !v); setPreview(null); }} colors={colors} />

        <ToggleRow label='Include related entities' value={includeRelated}
          onToggle={() => { setIncludeRelated((v) => !v); setPreview(null); }}
          colors={colors} disabled={!includeRelations} />

        <ToggleRow label='Include documents' value={includeDocuments}
          onToggle={() => { setIncludeDocuments((v) => !v); setPreview(null); }} colors={colors} />

        <ToggleRow label='Include files' value={includeFiles}
          onToggle={() => { setIncludeFiles((v) => !v); setPreview(null); }} colors={colors} />
      </Column>

      {divider}

      {/* Preview / Export */}
      <Column style={sectionStyle}>
        {!preview ? (
          <Row
            style={{ padding: '6px 12px', borderRadius: 4, background: colors?.bg2, cursor: selectedIds.length ? 'pointer' : 'not-allowed', justifyContent: 'center', opacity: selectedIds.length ? 1 : 0.4 }}
            onClick={handlePreview}>
            <div style={{ fontSize: '0.85em' }}>Preview</div>
          </Row>
        ) : (
          <Column style={{ gap: 6 }}>
            <div style={labelStyle}>Module will contain:</div>
            <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
              <Icon value='entities' size='1em' /> {preview.entityCount} entities
            </Row>
            <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
              <Icon value='relations' size='1em' /> {preview.relationCount} relations
            </Row>
            <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
              <Icon value='document' size='1em' /> {preview.documentCount} documents
            </Row>
            <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
              <Icon value='files' size='1em' /> {preview.fileCount} files
            </Row>
            {preview.themeCount > 0 && (
              <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
                <Icon value='palette' size='1em' /> {preview.themeCount} themes
              </Row>
            )}
            {(preview.entityTypeCount > 0 || preview.relationTypeCount > 0) && (
              <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
                <Icon value='tag' size='1em' /> {(preview.entityTypeCount || 0) + (preview.relationTypeCount || 0)} types
              </Row>
            )}

            <Row
              style={{ padding: '6px 12px', marginTop: 4, borderRadius: 4, background: colors?.green, color: colors?.bg, cursor: exporting ? 'wait' : 'pointer', justifyContent: 'center' }}
              onClick={!exporting ? handleExport : undefined}>
              <div style={{ fontSize: '0.85em', fontWeight: 'bold' }}>
                {exporting ? 'Exporting...' : 'Export Module'}
              </div>
            </Row>
          </Column>
        )}
      </Column>
    </Column>
  );
};
