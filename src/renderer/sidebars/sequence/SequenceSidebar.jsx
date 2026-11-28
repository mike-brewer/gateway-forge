import { memo, useCallback, useMemo, useState } from 'react';
import { Column, GSpacer, Icon, Row } from '../../common/dom';
import { useEntitiesStore } from '../../stores/useEntitiesStore';
import { useRelationsStore } from '../../stores/useRelationsStore';
import { useDocumentsStore } from '../../stores/useDocumentsStore';
import { useSequenceStore } from '../../stores/useSequenceStore';
import { useMenuStore } from '../../stores/useMenuStore';
import { useStateStore } from '../../stores/useStateStore';
import { Input } from '../../common/input';
import { capitalize } from '../../utils/helpers';

const containerStyle = { flexGrow: 1, overflow: 'hidden' };
const noShrinkStyle = { flexShrink: 0 };

const COLLECTIONS = ['entities', 'relations', 'documents'];

const SORT_OPTIONS = [
    { label: 'Default',               value: '' },
    { label: 'Name (A-Z)',            value: 'name_asc' },
    { label: 'Name (Z-A)',            value: 'name_desc' },
    { label: 'Steps (Most)',          value: 'steps_most' },
    { label: 'Steps (Least)',         value: 'steps_least' },
    { label: 'Date Created (Newest)', value: 'date_newest' },
    { label: 'Date Created (Oldest)', value: 'date_oldest' },
];

function sortSections(sections, sortBy) {
    if (!sortBy) return sections;
    const copy = [...sections];
    switch (sortBy) {
        case 'name_asc':    return copy.sort((a, b) => (a.section.name || '').localeCompare(b.section.name || ''));
        case 'name_desc':   return copy.sort((a, b) => (b.section.name || '').localeCompare(a.section.name || ''));
        case 'steps_most':  return copy.sort((a, b) => (b.section.items?.length || 0) - (a.section.items?.length || 0));
        case 'steps_least': return copy.sort((a, b) => (a.section.items?.length || 0) - (b.section.items?.length || 0));
        case 'date_newest': return copy.sort((a, b) => new Date(b.item.created_at || 0) - new Date(a.item.created_at || 0));
        case 'date_oldest': return copy.sort((a, b) => new Date(a.item.created_at || 0) - new Date(b.item.created_at || 0));
        default: return copy;
    }
}

function SequenceSidebar({ colors }) {
    const openMenu   = useMenuStore.getState().openRoot;
    const updateUI   = useStateStore(s => s.updateUI);

    const sidebarView = useStateStore(s => s.state?.ui?.sequenceSidebarView || null);
    const collection  = useStateStore(s => s.state?.ui?.sequenceSidebarCollection || 'entities');
    const sortBy      = useStateStore(s => s.state?.ui?.sequenceSidebarSort || '');
    const [searchString, setSearchString] = useState('');

    const entityById   = useEntitiesStore(s => s.byId);
    const entityAllIds = useEntitiesStore(s => s.allIds);
    const relById      = useRelationsStore(s => s.byId);
    const relAllIds    = useRelationsStore(s => s.allIds);
    const docById      = useDocumentsStore(s => s.byId);
    const docAllIds    = useDocumentsStore(s => s.allIds);

    const sequenceSections = useMemo(() => {
        let items = [];
        if (collection === 'entities') {
            items = entityAllIds.map(id => entityById[id]).filter(e => e && !e.deleted_at);
        } else if (collection === 'relations') {
            items = relAllIds.map(id => relById[id]).filter(r => r && !r.deleted_at);
        } else {
            items = docAllIds.map(id => docById[id]).filter(d => d && !d.deleted_at);
        }

        const raw = [];
        items.forEach(item => {
            (item?.data?.sections || [])
                .filter(s => s.type === 'sequence')
                .forEach(section => raw.push({ item, section }));
        });

        let filtered = raw;
        if (searchString.trim()) {
            const q = searchString.toLowerCase();
            filtered = raw.filter(({ item, section }) => {
                const itemName = (item?.name || item?.title || item?.data?.name || item?.data?.title || '').toLowerCase();
                const secName  = (section?.name || '').toLowerCase();
                return itemName.includes(q) || secName.includes(q);
            });
        }

        return sortSections(filtered, sortBy);
    }, [collection, entityAllIds, entityById, relAllIds, relById, docAllIds, docById, searchString, sortBy]);

    const selectCollection = useCallback((e) => {
        openMenu('sequence-collection-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: COLLECTIONS.map(opt => ({
                label: capitalize(opt),
                action: () => updateUI({ sequenceSidebarCollection: opt }),
            })),
        });
    }, [openMenu, updateUI]);

    const navBarStyle = useMemo(() => ({
        borderTop: `2px solid ${colors?.bg}`,
        borderBottom: `2px solid ${colors?.bg}`,
        overflow: 'hidden',
        background: colors?.bg2,
        flexShrink: 0,
    }), [colors?.bg, colors?.bg2]);

    return <Column style={containerStyle}>
        <Column style={navBarStyle}>
            <Row style={noShrinkStyle}>
                {/* Left — collection dropdown, like the relations sidebar */}
                <Icon
                    value='down'
                    label={capitalize(collection)}
                    style={{ padding: '5px', borderRight: `2px solid ${colors?.bg}` }}
                    bg={colors?.bg2}
                    hvBg={colors?.bg3}
                    flip={true}
                    onClick={selectCollection}
                    iconSize='1.4em'
                />

                <Icon value='sort' size='1.2em' hvBg={colors?.bg3} style={{ padding: 5 }}
                    onClick={() => updateUI({ sequenceSidebarView: sidebarView === 'sort' ? null : 'sort' })}
                    selected={sidebarView === 'sort'} />
                <Icon value='search' size='1.2em' hvBg={colors?.bg3} style={{ padding: 5 }}
                    onClick={() => updateUI({ sequenceSidebarView: sidebarView === 'search' ? null : 'search' })}
                    selected={sidebarView === 'search'} />

                <GSpacer />

                <div style={{ fontSize: '0.72em', color: colors?.text_dark, padding: '0 8px', alignSelf: 'center', flexShrink: 0 }}>
                    {sequenceSections.length}
                </div>
            </Row>

            {sidebarView === 'sort'   && <SequenceSidebarSort   colors={colors} sortBy={sortBy} />}
            {sidebarView === 'search' && <SequenceSidebarSearch colors={colors} searchString={searchString} setSearchString={setSearchString} />}
        </Column>

        <SequenceCollection colors={colors} sections={sequenceSections} />
    </Column>;
}


/* ── Sort sub-panel ─────────────────────────────────────────────── */
const SequenceSidebarSort = ({ colors, sortBy }) => {
    const onSelect = useCallback((value) => {
        useStateStore.getState().updateUI({ sequenceSidebarSort: value });
    }, []);

    const onSelectSort = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('custom-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: SORT_OPTIONS.map(o => ({ label: o.label, action: () => onSelect(o.value) })),
        });
    }, [onSelect]);

    const currentLabel = SORT_OPTIONS.find(o => o.value === sortBy)?.label || 'Default';

    return <Row style={{ padding: 5, background: colors?.bg3 }}>
        <div>Sort By</div>
        <GSpacer />
        <Icon value='down' flip={true} label={currentLabel} bg={colors?.bg2} hvBg={colors?.bg} style={{ borderRadius: 3 }}
            onClick={onSelectSort} />
    </Row>;
};


/* ── Search sub-panel ───────────────────────────────────────────── */
const SequenceSidebarSearch = ({ colors, searchString, setSearchString }) => {
    return <Row style={{ padding: 5, gap: 3, background: colors?.bg3, alignItems: 'center' }}>
        <Input placeholder='Search Sequences' style={{ flexGrow: 1, border: 'none' }} value={searchString || ''} onChange={setSearchString} />
        <Icon value='close' size='1.1em' onClick={() => setSearchString('')} />
    </Row>;
};


/* ── Sequence list ──────────────────────────────────────────────── */
function SequenceCollection({ colors, sections }) {
    const playSequence = useCallback((item, section) => {
        if (!section?.items?.length) return;
        const entityId = item?.id ?? null;
        const sectionId = section?.id ?? null;
        const linked = section?.linkedSequences?.length > 0 ? section.linkedSequences : null;
        const meta = { ownerEntityId: entityId, sequenceName: section?.name || null };
        const onUpdateStep = (stepId, patch) => {
            if (!entityId || !sectionId) return;
            const { byId: ents } = useEntitiesStore.getState();
            const { byId: rels } = useRelationsStore.getState();
            const { byId: docs } = useDocumentsStore.getState();
            const liveItem = ents[entityId] || rels[entityId] || docs[entityId];
            if (!liveItem) return;
            const liveSections = liveItem.data?.sections || [];
            const secIdx = liveSections.findIndex(s => s.id === sectionId);
            if (secIdx === -1) return;
            const liveSection = liveSections[secIdx];
            const updatedItems = (liveSection?.items || []).map(s => s?.id === stepId ? { ...s, ...patch } : s);
            const updatedSections = [...liveSections];
            updatedSections[secIdx] = { ...liveSection, items: updatedItems };
            const updatedData = { data: { ...(liveItem.data || {}), sections: updatedSections } };
            if (ents[entityId]) useEntitiesStore.getState().update(entityId, updatedData);
            else if (rels[entityId]) useRelationsStore.getState().update(entityId, updatedData);
            else useDocumentsStore.getState().update(entityId, updatedData);
        };
        useSequenceStore.getState().prepare(section.items, onUpdateStep, linked, meta);
    }, []);

    const openProperties = useCallback((item) => {
        useStateStore.getState().update({ openedId: item.id });
    }, []);

    return <Column style={{ flexGrow: 1, overflow: 'auto', scrollbarWidth: 'thin', padding: '4px 4px', gap: 2 }}>
        {sections.length === 0 && (
            <div style={{ color: colors?.text_dark, fontSize: '0.85em', padding: '10px 12px', opacity: 0.6 }}>
                No sequences found.
            </div>
        )}
        {sections.map(({ item, section }) => (
            <SequenceEntry
                key={section.id}
                item={item}
                section={section}
                colors={colors}
                onPlay={() => playSequence(item, section)}
                onOpen={() => openProperties(item)}
            />
        ))}
    </Column>;
}


/* ── Individual sequence row ────────────────────────────────────── */
const SequenceEntry = memo(function SequenceEntry({ item, section, colors, onPlay, onOpen }) {
    const [hover, setHover] = useState(false);

    const itemName    = item?.name || item?.title || item?.data?.name || item?.data?.title || 'Untitled';
    const sectionName = section?.name || 'Sequence';
    const stepCount   = (section?.items || []).length;
    const hasSteps    = stepCount > 0;

    return <Row
        style={{
            alignItems: 'center',
            gap: 6,
            padding: '5px 8px',
            borderRadius: 4,
            background: hover ? colors?.bg2 : 'transparent',
            cursor: 'default',
            flexShrink: 0,
        }}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
    >
        <Icon value='sequence' size='1em' colored={colors?.violet} style={{ flexShrink: 0 }} />

        <Column style={{ flexGrow: 1, minWidth: 0, gap: 1 }}>
            <div style={{ fontSize: '0.85em', color: colors?.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {sectionName}
            </div>
            <div style={{ fontSize: '0.72em', color: colors?.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {itemName} &middot; {stepCount} step{stepCount !== 1 ? 's' : ''}
            </div>
        </Column>

        {hover && (
            <Icon value='info' size='0.95em' hvColor={colors?.text} hvBg={colors?.bg3}
                style={{ padding: 3, borderRadius: 3, flexShrink: 0 }}
                title='Open properties'
                onClick={(e) => { e.stopPropagation(); onOpen(); }}
            />
        )}

        <Icon
            value='play'
            size='0.95em'
            color={hasSteps ? colors?.green : colors?.text_dark}
            hvColor={hasSteps ? colors?.green : undefined}
            hvBg={hasSteps ? colors?.bg3 : undefined}
            style={{ padding: 3, borderRadius: 3, flexShrink: 0, opacity: hasSteps ? 1 : 0.3 }}
            title={hasSteps ? 'Play sequence' : 'No steps'}
            onClick={(e) => { e.stopPropagation(); if (hasSteps) onPlay(); }}
        />
    </Row>;
});

export default SequenceSidebar;
