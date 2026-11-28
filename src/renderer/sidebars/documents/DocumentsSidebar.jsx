import React, { useCallback, useMemo, useState } from 'react';
import { Column, GSpacer, Icon, Row } from '../../common/dom';
import { useDocumentsStore } from '../../stores/useDocumentsStore';
import { useEntitiesStore } from '../../stores/useEntitiesStore';
import { useMenuStore } from '../../stores/useMenuStore';
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { Input } from '../../common/input';
import DocumentsCollection from './DocumentsCollection';
import { capitalize, getAllProjectTags } from '../../utils/helpers';




const containerStyle = { flexGrow: 1, overflow: 'hidden' };
const noShrinkStyle = { flexShrink: 0 };


function DocumentsSidebar({ colors }) {
    const openMenu = useMenuStore.getState().openRoot;
    const updateUI = useStateStore((s) => s.updateUI);
    const canEdit = true;
    const documentsSidebarView = useStateStore((s) => s.state?.ui?.documentsSidebarView || null);
    const filterTags = useStateStore((s) => s.state?.ui?.documentsSidebarFilterTags || null);
    const selectedDocumentIds = useStateStore((s) => s.state?.selectedDocumentIds || null);
    const [searchString, setSearchString] = useState('');


    const navBarStyle = useMemo(() => ({
        borderTop: `2px solid ${colors?.bg}`,
        borderBottom: `2px solid ${colors?.bg}`,
        overflow: 'hidden',
        background: colors?.bg2,
        flexShrink: 0,
    }), [colors?.bg, colors?.bg2]);

    const openCreateWithParent = useCallback((e) => {
        const { byId, allIds } = useEntitiesStore.getState();
        const entities = allIds.map(id => byId[id]).filter(Boolean);
        const collection = entities.map(entity => ({
            label: entity.name || entity.id,
            action: async () => {
                const create = useDocumentsStore.getState().create;
                await create({ parent_id: entity.id });
            },
        }));
        openMenu('new-document-entity-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
        });
    }, [openMenu]);

    const openDeleteConfirmation = useCallback((e) => {
        const selectedIds = (selectedDocumentIds || []).filter(Boolean);

        if (documentsSidebarView === 'deleted' || selectedIds.length === 0) {
            updateUI({ documentsSidebarView: documentsSidebarView === 'deleted' ? null : 'deleted' });
            return;
        }

        openMenu('confirmation-menu', {
            type: 'confirmation-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            label: selectedIds.length === 1 ? 'Delete document?' : `Delete ${selectedIds.length} documents?`,
            message: selectedIds.length === 1
                ? 'This will move the selected document to trash.'
                : `This will move ${selectedIds.length} selected documents to trash.`,
            onConfirm: async () => {
                const del = useDocumentsStore.getState().delete;
                await del(selectedIds);
                useStateStore.getState().update({ selectedDocumentIds: [] });
            },
        });
    }, [documentsSidebarView, selectedDocumentIds, updateUI, openMenu]);


    return <Column style={containerStyle}>
        <Column style={navBarStyle}>
            <Row style={noShrinkStyle}>
                <Icon value='sort' size='1.2em' hvBg={colors?.bg3} style={{ padding: 5 }}
                    onClick={() => updateUI({ documentsSidebarView: documentsSidebarView === 'sort' ? null : 'sort' })}
                    selected={documentsSidebarView === 'sort'} />
                <Icon value='filter' size='1.2em' hvBg={colors?.bg3} style={{ padding: 5 }}
                    onClick={() => updateUI({ documentsSidebarView: documentsSidebarView === 'filter' ? null : 'filter' })}
                    selected={documentsSidebarView === 'filter'}
                    color={(filterTags && filterTags.length > 0) ? colors?.blue : undefined} />
                <Icon value='search' size='1.2em' hvBg={colors?.bg3} style={{ padding: 5 }}
                    onClick={() => updateUI({ documentsSidebarView: documentsSidebarView === 'search' ? null : 'search' })}
                    selected={documentsSidebarView === 'search'} />
                {canEdit && <Icon value='add' size='1.2em' hvBg={colors?.bg3} style={{ padding: 5, borderLeft: `2px solid ${colors?.bg}` }}
                    onClick={openCreateWithParent} />}
                <div style={{height: '100%', borderLeft: `2px solid ${colors?.bg}`}} />


                <GSpacer />

                {canEdit && <Icon value='delete' size='1.2em' hvBg={colors?.bg3} style={{ padding: 5, borderLeft: `2px solid ${colors?.bg}` }}
                    selected={documentsSidebarView === 'deleted'} fillOnHover={true}
                    hvColor={colors?.red}
                    onClick={openDeleteConfirmation} />}
            </Row>

            {documentsSidebarView === 'sort' && <DocumentsSidebarSort colors={colors} />}
            {documentsSidebarView === 'deleted' && <DocumentsSidebarDeleted colors={colors} />}
            {documentsSidebarView === 'search' && <DocumentsSidebarSearch colors={colors} searchString={searchString} setSearchString={setSearchString} />}
            {documentsSidebarView === 'filter' && <DocumentsSidebarFilter colors={colors} filterTags={filterTags} />}
        </Column>

        <DocumentsCollection
            colors={colors}
            showDeleted={documentsSidebarView === 'deleted'}
            searchString={searchString}
            filterTags={filterTags}
        />
    </Column>;
}




const DocumentsSidebarSort = ({ colors }) => {
    const documentsSidebarSort = useStateStore((s) => s.state?.ui?.documentsSidebarSort || null);

    const onSelect = useCallback((item) => {
        const updateUI = useStateStore.getState().updateUI;
        updateUI({ documentsSidebarSort: item });
    }, []);

    const onSelectSort = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('custom-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            collection: [
                { label: 'Default', action: () => onSelect('') },
                { label: 'Title (A-Z)', action: () => onSelect('title_asc') },
                { label: 'Title (Z-A)', action: () => onSelect('title_desc') },
                { label: 'Date Created (Newest)', action: () => onSelect('date_newest') },
                { label: 'Date Created (Oldest)', action: () => onSelect('date_oldest') },
                { label: 'Type (A-Z)', action: () => onSelect('type_asc') },
                { label: 'Type (Z-A)', action: () => onSelect('type_desc') },
                { label: 'Documents (Most)', action: () => onSelect('docs_most') },
                { label: 'Documents (Least)', action: () => onSelect('docs_least') },
            ]
        });
    }, [onSelect]);

    return <Row style={{ padding: 5, background: colors?.bg3 }}>
        <div>Sort By</div>
        <GSpacer />
        <Icon value='down' flip={true} label={capitalize(documentsSidebarSort)} bg={colors?.bg2} hvBg={colors?.bg} style={{ borderRadius: 3 }}
            onClick={onSelectSort} />
    </Row>;
};
const DocumentsSidebarSearch = ({ colors, searchString, setSearchString }) => {
    return <Row style={{ padding: 5, gap: 3, background: colors?.bg3, alignItems: 'center' }}>
        <Input placeholder='Search Documents' style={{ flexGrow: 1, border: 'none' }} value={searchString || ''} onChange={setSearchString} />
        <Icon value='close' size='1.1em' onClick={() => setSearchString('')} />
    </Row>;
};


const FilterTagChip = ({ tag, colors, onRemove }) => {
    return <Row style={{
        fontSize: '0.78em',
        background: `${colors?.violet}18`,
        border: `1px solid ${colors?.violet}33`,
        padding: '2px 6px',
        borderRadius: 10,
        alignItems: 'center',
        gap: 3,
        color: colors?.violet,
        cursor: 'default',
        whiteSpace: 'nowrap',
    }}>
        <span>#</span>
        <span>{capitalize(tag)}</span>
        <Icon value='close' size='0.65em' color={colors?.violet} hvColor={colors?.red}
            style={{ padding: 1, cursor: 'pointer', flexShrink: 0 }}
            onClick={(e) => { e.stopPropagation(); onRemove(tag); }} />
    </Row>;
};


const DocumentsSidebarFilter = ({ colors, filterTags }) => {
    const selectTag = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const currentTags = filterTags || [];

        const collection = getAllProjectTags()
            .filter(t => !currentTags.includes(t))
            .map(t => ({
                label: capitalize(t),
                action: () => {
                    const updateUI = useStateStore.getState().updateUI;
                    updateUI({ documentsSidebarFilterTags: [...currentTags, t] });
                }
            }));

        openMenu('filter-tag-selection', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
        });
    }, [filterTags]);

    const removeTag = useCallback((tag) => {
        const updateUI = useStateStore.getState().updateUI;
        const currentTags = filterTags || [];
        const updated = currentTags.filter(t => t !== tag);
        updateUI({ documentsSidebarFilterTags: updated.length > 0 ? updated : null });
    }, [filterTags]);

    const clearAllFilters = useCallback(() => {
        const updateUI = useStateStore.getState().updateUI;
        updateUI({ documentsSidebarFilterTags: null });
    }, []);

    const hasAnyFilter = filterTags && filterTags.length > 0;

    return <Column style={{ padding: 5, background: colors?.bg3, gap: 5 }}>
        <Row style={{ gap: 4, alignItems: 'flex-start' }}>
            <div style={{ fontSize: '0.7em', color: colors?.text_dark, width: 48, flexShrink: 0, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', paddingTop: 3 }}>Tags</div>
            <Row style={{ flexWrap: 'wrap', gap: 3, flexGrow: 1, alignItems: 'center' }}>
                {filterTags?.map(tag => (
                    <FilterTagChip key={tag} tag={tag} colors={colors} onRemove={removeTag} />
                ))}
                <Icon value='add' size='0.85em' hvBg={colors?.bg}
                    style={{ padding: 3, borderRadius: 3, border: `1px dashed ${colors?.text_dark}33` }}
                    onClick={selectTag} />
            </Row>
        </Row>

        {hasAnyFilter && (
            <Row style={{ justifyContent: 'flex-end' }}>
                <Row style={{
                    fontSize: '0.72em',
                    color: colors?.red,
                    cursor: 'pointer',
                    padding: '2px 6px',
                    borderRadius: 3,
                    gap: 3,
                    alignItems: 'center',
                    opacity: 0.8,
                    transition: 'opacity 0.15s',
                }} onClick={clearAllFilters}>
                    <Icon value='close' size='0.7em' color={colors?.red} style={{ padding: 0 }} />
                    <span>Clear Filters</span>
                </Row>
            </Row>
        )}
    </Column>;
};


const DocumentsSidebarDeleted = ({ colors }) => {
    const openMenu = useMenuStore.getState().openRoot;

    const hardDelete = useCallback((e) => {
        openMenu('hard-delete-document-menu', {
            type: 'hard-delete-document-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            anchorRect: e.target.getBoundingClientRect(),
            deleteAll: true,
        });
    }, [openMenu]);

    const restoreAll = useCallback(() => {
        const trashIds = useDocumentsStore.getState().trashIds;
        const restore = useDocumentsStore.getState().restore;
        if (trashIds.length > 0) {
            restore([...trashIds]);
        }
    }, []);

    return <Row style={{ background: colors?.bg3, alignItems: 'center', gap: 2, padding: 2 }}>
        <b style={{ marginLeft: 10 }}>Deleted</b>
        <GSpacer />
        <Icon label='Restore All' bg={colors?.bg2} hvBg={colors?.bg} color={colors?.green} style={{ padding: '5px 10px 5px 5px', borderRadius: 3 }}
            onClick={restoreAll} />
        <Icon label='Empty Trash' bg={colors?.bg2} hvBg={colors?.bg} color={colors?.red} style={{ padding: '5px 10px 5px 5px', borderRadius: 3 }}
            onClick={hardDelete} />
    </Row>;
};


export default DocumentsSidebar;