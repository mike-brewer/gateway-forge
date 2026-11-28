





// ─── Import Panel ────────────────────────────────────────────────────

import { useCallback, useMemo, useState } from "react";
import { useMenuStore } from "../../stores/useMenuStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { Column, Icon, Row } from "../../common/dom";
import { chipStyle, labelStyle, rowCenterStyle, sectionStyle, ToggleRow } from "./utils";






export const ImportPanel = ({ colors }) => {
  const [moduleData, setModuleData] = useState(null);
  const [conflictStrategy, setConflictStrategy] = useState('skip');
  const [importEntities, setImportEntities] = useState(true);
  const [importRelations, setImportRelations] = useState(true);
  const [importDocuments, setImportDocuments] = useState(true);
  const [importFiles, setImportFiles] = useState(true);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const openMenu = useMenuStore.getState().openRoot;
  const notify = useNotificationStore((s) => s.notify);


  const handleSelectFile = useCallback(async () => {
    try {
      const res = await window.api.module.readModule();
      if (res?.ok && res.module) {
        setModuleData(res.module);
        setResult(null);
        notify({ type: 'success', message: 'Module file loaded successfully' });
      } else {
        notify({ type: 'error', message: 'Failed to read module file' });
      }
    } catch (err) {
      console.error('Module read error:', err);
      notify({ type: 'error', message: 'Failed to read module file' });
    }
  }, [notify]);


  const handleImport = useCallback(async () => {
    if (!moduleData) return;
    setImporting(true);
    try {
      const res = await window.api.module.importModule(moduleData, {
        conflictStrategy,
        importEntities,
        importRelations,
        importDocuments,
        importFiles,
      });
      if (res?.ok) {
        setResult(res.summary);
        const summary = res.summary;
        const parts = [];
        if (summary?.entitiesImported) parts.push(`${summary.entitiesImported} entities`);
        if (summary?.relationsImported) parts.push(`${summary.relationsImported} relations`);
        if (summary?.documentsImported) parts.push(`${summary.documentsImported} documents`);
        if (summary?.themesAdded) parts.push(`${summary.themesAdded} themes`);
        if (summary?.typesAdded || summary?.typesMerged) {
          const typeCount = (summary.typesAdded || 0) + (summary.typesMerged || 0);
          parts.push(`${typeCount} types`);
        }
        notify({ 
          type: 'success', 
          message: `Imported ${parts.join(', ')}` 
        });
      } else {
        notify({ type: 'error', message: 'Failed to import module' });
      }
    } catch (err) {
      console.error('Module import error:', err);
      notify({ type: 'error', message: 'Failed to import module' });
    } finally {
      setImporting(false);
    }
  }, [moduleData, conflictStrategy, importEntities, importRelations, importDocuments, importFiles, notify]);


  const handleClear = useCallback(() => {
    setModuleData(null);
    setResult(null);
  }, []);


  const openConflictMenu = useCallback((e) => {
    openMenu('custom-menu', {
      type: 'custom-menu',
      position: { x: e.clientX, y: e.clientY },
      anchorRect: e.target.getBoundingClientRect(),
      sections: [{
        bottomBorder: false,
        options: [
          { label: 'Skip duplicates', icon: 'skip', action: () => { setConflictStrategy('skip'); } },
          { label: 'Overwrite duplicates', icon: 'replace', action: () => { setConflictStrategy('overwrite'); } },
          { label: 'Import as new', icon: 'add', action: () => { setConflictStrategy('duplicate'); } },
        ],
      }],
    });
  }, [openMenu]);


  const divider = useMemo(() => (
    <div style={{ borderTop: `1px solid ${colors?.bg}`, width: '100%' }} />
  ), [colors?.bg]);

  const conflictLabels = { skip: 'Skip duplicates', overwrite: 'Overwrite duplicates', duplicate: 'Import as new' };


  // ── Result summary ──
  if (result) {
    return (
      <Column style={{ gap: 2, overflow: 'auto', flexGrow: 1 }}>
        <Column style={sectionStyle}>
          <div style={{ ...labelStyle, color: colors?.green, fontWeight: 'bold' }}>Import Complete</div>
        </Column>
        {divider}
        <Column style={{ ...sectionStyle, gap: 4, fontSize: '0.85em' }}>
          <Row style={rowCenterStyle}><Icon value='entities' size='1em' /> {result.entitiesImported} imported, {result.entitiesSkipped} skipped</Row>
          <Row style={rowCenterStyle}><Icon value='relations' size='1em' /> {result.relationsImported} imported, {result.relationsSkipped} skipped</Row>
          <Row style={rowCenterStyle}><Icon value='document' size='1em' /> {result.documentsImported} imported, {result.documentsSkipped} skipped</Row>
          <Row style={rowCenterStyle}><Icon value='files' size='1em' /> {result.filesImported} imported, {result.filesSkipped} skipped</Row>
          {(result.themesAdded > 0 || result.themesSkipped > 0) && (
            <Row style={rowCenterStyle}><Icon value='palette' size='1em' /> {result.themesAdded} themes added, {result.themesSkipped} skipped</Row>
          )}
          {(result.typesAdded > 0 || result.typesMerged > 0) && (
            <Row style={rowCenterStyle}><Icon value='tag' size='1em' /> {result.typesAdded} types added, {result.typesMerged} merged</Row>
          )}
        </Column>
        {divider}
        <Column style={sectionStyle}>
          <Row
            style={{ padding: '6px 12px', borderRadius: 4, background: colors?.bg2, cursor: 'pointer', justifyContent: 'center' }}
            onClick={handleClear}>
            <div style={{ fontSize: '0.85em' }}>Done</div>
          </Row>
        </Column>
      </Column>
    );
  }


  // ── No file selected yet ──
  if (!moduleData) {
    return (
      <Column style={{ gap: 2, overflow: 'auto', flexGrow: 1 }}>
        <Column style={sectionStyle}>
          <Row
            style={{ padding: '6px 12px', borderRadius: 4, background: colors?.bg2, cursor: 'pointer', justifyContent: 'center' }}
            onClick={handleSelectFile}>
            <Icon value='files' size='1em' style={{ marginRight: 6 }} />
            <div style={{ fontSize: '0.85em' }}>Select .gwfm file</div>
          </Row>
        </Column>
      </Column>
    );
  }


  // ── File selected — show contents & options ──
  return (
    <Column style={{ gap: 2, overflow: 'auto', flexGrow: 1 }}>
      
      {/* Module info */}
      <Column style={sectionStyle}>
        <Row style={rowCenterStyle}>
          <div style={{ fontWeight: 'bold', fontSize: '0.9em', flexGrow: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {moduleData.name}
          </div>
          <Icon value='close' size='0.9em' hvColor={colors?.red} onClick={handleClear} />
        </Row>
        {moduleData.sourceProject && (
          <div style={{ fontSize: '0.75em', opacity: 0.5 }}>
            from: {moduleData.sourceProject}
          </div>
        )}
      </Column>

      {divider}

      {/* Contents summary */}
      <Column style={{ ...sectionStyle, gap: 4 }}>
        <div style={labelStyle}>Contains</div>
        <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
          <Icon value='entities' size='1em' /> {moduleData.entities?.length || 0} entities
        </Row>
        <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
          <Icon value='relations' size='1em' /> {moduleData.relations?.length || 0} relations
        </Row>
        <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
          <Icon value='document' size='1em' /> {moduleData.documents?.length || 0} documents
        </Row>
        <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
          <Icon value='files' size='1em' /> {moduleData.files?.length || 0} files
        </Row>
        {moduleData.themes?.length > 0 && (
          <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
            <Icon value='palette' size='1em' /> {moduleData.themes.length} themes
          </Row>
        )}
        {(Object.keys(moduleData.types?.entity || {}).length > 0 || Object.keys(moduleData.types?.relation || {}).length > 0) && (
          <Row style={{ ...rowCenterStyle, fontSize: '0.85em' }}>
            <Icon value='tag' size='1em' /> {Object.keys(moduleData.types?.entity || {}).length + Object.keys(moduleData.types?.relation || {}).length} types
          </Row>
        )}
      </Column>

      {divider}

      {/* Import toggles */}
      <Column style={{ ...sectionStyle, gap: 8 }}>
        <div style={labelStyle}>Import Options</div>

        <ToggleRow label='Import entities' value={importEntities}
          onToggle={() => setImportEntities((v) => !v)} colors={colors} />

        <ToggleRow label='Import relations' value={importRelations}
          onToggle={() => setImportRelations((v) => !v)} colors={colors} />

        <ToggleRow label='Import documents' value={importDocuments}
          onToggle={() => setImportDocuments((v) => !v)} colors={colors} />

        <ToggleRow label='Import files' value={importFiles}
          onToggle={() => setImportFiles((v) => !v)} colors={colors} />
      </Column>

      {divider}

      {/* Conflict strategy */}
      <Column style={sectionStyle}>
        <div style={labelStyle}>Conflict handling</div>
        <Row
          style={{ ...chipStyle(colors), cursor: 'pointer', padding: '4px 8px' }}
          onClick={openConflictMenu}>
          <div style={{ fontSize: '0.85em' }}>{conflictLabels[conflictStrategy]}</div>
          <Icon value='down' size='0.7em' />
        </Row>
      </Column>

      {divider}

      {/* Import button */}
      <Column style={sectionStyle}>
        <Row
          style={{ padding: '6px 12px', borderRadius: 4, background: colors?.green, color: colors?.bg, cursor: importing ? 'wait' : 'pointer', justifyContent: 'center' }}
          onClick={!importing ? handleImport : undefined}>
          <div style={{ fontSize: '0.85em', fontWeight: 'bold' }}>
            {importing ? 'Importing...' : 'Import Module'}
          </div>
        </Row>
      </Column>
    </Column>
  );
};
