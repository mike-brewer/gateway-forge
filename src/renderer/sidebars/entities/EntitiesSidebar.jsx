import React, { useCallback, useMemo, useState } from 'react'
import { Column, GSpacer, Icon, Row } from '../../common/dom'
import { useEntitiesStore } from '../../stores/useEntitiesStore'
import { useMenuStore } from '../../stores/useMenuStore';
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { Input } from '../../common/input';
import EntitiesCollection from './EntitiesCollection';
import { SearchedEntities } from './SearchedEntities';
import { useSelectSubtype, useSelectType, useNormalizeCustomOrder } from './hooks';
import { capitalize, getAllEntities, getAllProjectTags } from '../../utils/helpers';




const containerStyle = {flexGrow: 1, overflow: 'hidden'};
const noShrinkStyle = {flexShrink: 0};


function EntitiesSidebar({ colors }) {
    const openMenu = useMenuStore.getState().openRoot;
    const updateUI = useStateStore((s) => s.updateUI);
    const canEdit = true;
    const [searchString, setSearchString] = useState("");
    const closeGroup = useMenuStore((s) => s.closeGroup);
    const entitiesSidebarView = useStateStore((s) => s.state?.ui?.entitiesSidebarView || null);
    const filterType = useStateStore((s) => s.state?.ui?.entitiesSidebarFilterType || null);
    const filterSubType = useStateStore((s) => s.state?.ui?.entitiesSidebarFilterSubType || null);
    const filterTags = useStateStore((s) => s.state?.ui?.entitiesSidebarFilterTags || null);
    const sortBy = useStateStore((s) => s.state?.ui?.entitiesSidebarSort ?? '');
    const normalizeCustomOrder = useNormalizeCustomOrder();




    const onCreate = useCallback(async (e) => {

        openMenu('entity-create-menu', {
            type: 'entity-create',
            anchorRect: e.target.getBoundingClientRect(),
            position: {
                x: e.clientX,
                y: e.clientY
            },
            onCreateEntity: (newEnt) => {
            },
            doNotClose: true
        });
    }, []);


    

    const openOptionsMenu = useCallback((e) => {
        e.stopPropagation();
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            anchorRect: e.target.getBoundingClientRect(),
            sections: [
                { 
                    bottomBorder: false, 
                    options: [
                        { label: 'Close All', icon: 'close', 
                            color: colors?.red,
                            action: () => {
                                updateUI({ openedEntities: [] })
                                closeGroup('custom-menu');
                            }
                        }
                    ]
                }
            ]
        })
    }, [openMenu, updateUI, closeGroup]);



    const navBarStyle = useMemo(() => ({borderTop: `2px solid ${colors?.bg}`, borderBottom: `2px solid ${colors?.bg}`, overflow: 'hidden', background: colors?.bg2, flexShrink: 0}), [colors?.bg, colors?.bg2]);


    return <Column style={containerStyle}>
        <Column style={navBarStyle}>
            <Row style={noShrinkStyle}>
                <Icon value='options' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, borderRight: `2px solid ${colors?.bg}`}} 
                    onClick={openOptionsMenu} />

                <Icon value='sort' size='1.2em' hvBg={colors?.bg3} style={{padding: 5}} 
                    onClick={() => updateUI({ entitiesSidebarView: entitiesSidebarView === 'sort' ? null : 'sort' })}
                    selected={entitiesSidebarView === 'sort'}
                    color={sortBy ? colors?.blue : undefined} />
                
                <Icon value='filter' size='1.2em' hvBg={colors?.bg3} style={{padding: 5}} 
                    onClick={() => updateUI({ entitiesSidebarView: entitiesSidebarView === 'filter' ? null : 'filter' })}
                    selected={entitiesSidebarView === 'filter'}
                    color={(filterType || filterSubType || (filterTags && filterTags.length > 0)) ? colors?.blue : undefined}  />
                
                <Icon value='search' size='1.2em' hvBg={colors?.bg3} style={{padding: 5}} 
                    onClick={() => updateUI({ entitiesSidebarView: entitiesSidebarView === 'search' ? null : 'search' })}
                    selected={entitiesSidebarView === 'search'} />
                
                {canEdit && <Icon value='add' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`, borderRight: `2px solid ${colors?.bg}`}}  onClick={onCreate} />}


                <GSpacer />

                <Icon value='delete' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`}} selected={entitiesSidebarView === 'deleted'} fillOnHover={true} 
                    hvColor={colors?.red} onClick={() => updateUI({ entitiesSidebarView: entitiesSidebarView === 'deleted' ? null : 'deleted' })} />

            </Row>

            {entitiesSidebarView === 'sort' && <EntitiesSidebarSort colors={colors} /> }
            {entitiesSidebarView === 'deleted' && <EntitiesSidebarDeleted colors={colors} /> }
            {entitiesSidebarView === 'search' && <EntitiesSidebarSearch colors={colors} searchString={searchString} setSearchString={setSearchString} />}
            {entitiesSidebarView === 'filter' && <EntitiesSidebarFilter colors={colors} filterType={filterType} filterSubType={filterSubType} filterTags={filterTags} />}
        </Column>

        {searchString && (
            <SearchedEntities colors={colors} searchString={searchString} />
        )}
    
        <EntitiesCollection 
            colors={colors} 
            showDeleted={entitiesSidebarView === 'deleted'} 
            filterType={filterType}
            filterSubType={filterSubType}
            filterTags={filterTags}
            sortBy={sortBy}
        />
    </Column>
};






const SORT_LABELS = {
    '': 'Default',
    'folders_first': 'Folders First A–Z',
    'name_asc': 'Name A–Z',
    'name_desc': 'Name Z–A',
    'date_newest': 'Newest First',
    'date_oldest': 'Oldest First',
    'type_asc': 'Type A–Z',
    'type_desc': 'Type Z–A',
    'contained_most': 'Most Children',
    'contained_least': 'Fewest Children',
};

const EntitiesSidebarSort = ({ colors }) => {

    const entitiesSidebarSort = useStateStore((s) => s.state?.ui?.entitiesSidebarSort ?? '');

    const onSelect = useCallback((key) => {
        const updateUI = useStateStore.getState().updateUI;
        updateUI({ entitiesSidebarSort: key ?? '' });
    }, []);

    const onSelectSort = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('custom-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: Object.entries(SORT_LABELS).map(([key, label]) => ({
                label,
                action: () => onSelect(key),
            })),
        });
    }, [onSelect]);

    const activeLabel = SORT_LABELS[entitiesSidebarSort] ?? SORT_LABELS[''];

    return <Row style={{padding: 5, background: colors?.bg3, gap: 4, alignItems: 'center'}}>
        <div style={{fontSize: '0.7em', color: colors?.text_dark, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px'}}>Sort</div>
        <GSpacer />
        <FilterChip
            label={activeLabel}
            active={!!entitiesSidebarSort}
            colors={colors}
            onClick={onSelectSort}
            onClear={entitiesSidebarSort ? () => onSelect('') : undefined}
        />
    </Row>
};







const EntitiesSidebarSearch = ({ colors, searchString, setSearchString }) => {

    return <Row style={{padding: 5, gap: 3, background: colors?.bg3, alignItems: 'center'}}>
        <Input placeholder='Search Entities' style={{flexGrow: 1, border: 'none'}} value={searchString || ''} onChange={setSearchString} />
        <Icon value='close' size='1.1em' onClick={() => setSearchString('')} />
    </Row>
};


const FilterChip = ({ label, active, icon, color, colors, onClick, onClear }) => {
    return <Row style={{
        padding: '3px 8px',
        borderRadius: 4,
        background: active ? `${colors?.text_dark}18` : colors?.bg2,
        border: active ? `1px solid ${colors?.text_dark}44` : `1px solid transparent`,
        alignItems: 'center',
        gap: 4,
        cursor: 'pointer',
        flexGrow: 1,
        transition: 'all 0.15s ease',
        minWidth: 0,
    }} onClick={onClick}>
        <div style={{
            fontSize: '0.8em',
            color: active ? (colors?.text) : colors?.text_dark,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flexGrow: 1,
            fontWeight: active ? 500 : 400,
        }}>
            {label}
        </div>
        {active && onClear && <Icon value='close' size='0.7em' color={colors?.text_dark} hvColor={colors?.red}
            style={{flexShrink: 0, padding: 1, borderRadius: 2}}
            onClick={(e) => { e.stopPropagation(); onClear(); }} />}
    </Row>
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
            style={{padding: 1, cursor: 'pointer', flexShrink: 0}}
            onClick={(e) => { e.stopPropagation(); onRemove(tag); }} />
    </Row>
};

const EntitiesSidebarFilter = ({ colors, filterType, filterSubType, filterTags }) => {
    
    const selectType = useSelectType((t) => {
        const updateUI = useStateStore.getState().updateUI;
        updateUI({ 
            entitiesSidebarFilterType: t,
            entitiesSidebarFilterSubType: null
        });
    });

    const selectSubType = useSelectSubtype(filterType, (st) => {
        const updateUI = useStateStore.getState().updateUI;
        updateUI({ entitiesSidebarFilterSubType: st });
    });

    const selectTag = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const currentTags = filterTags || [];

        const collection = getAllProjectTags()
            .filter(t => !currentTags.includes(t))
            .map(t => ({
                label: capitalize(t),
                action: () => {
                    const updateUI = useStateStore.getState().updateUI;
                    updateUI({ entitiesSidebarFilterTags: [...currentTags, t] });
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
        updateUI({ entitiesSidebarFilterTags: updated.length > 0 ? updated : null });
    }, [filterTags]);

    const clearAllFilters = useCallback(() => {
        const updateUI = useStateStore.getState().updateUI;
        updateUI({ 
            entitiesSidebarFilterType: null,
            entitiesSidebarFilterSubType: null,
            entitiesSidebarFilterTags: null
        });
    }, []);

    const hasAnyFilter = filterType || filterSubType || (filterTags && filterTags.length > 0);

    return <Column style={{padding: 5, background: colors?.bg3, gap: 5}}>
        {/* Type & Subtype row */}
        <Row style={{gap: 4, alignItems: 'center'}}>
            <div style={{fontSize: '0.7em', color: colors?.text_dark, width: 48, flexShrink: 0, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px'}}>Type</div>
            <FilterChip
                label={filterType ? capitalize(filterType) : 'Any Type'}
                active={!!filterType}
                icon={filterType || 'filter'}
                color={filterType ? colors?.blue : null}
                colors={colors}
                onClick={selectType}
                onClear={() => {
                    const updateUI = useStateStore.getState().updateUI;
                    updateUI({ entitiesSidebarFilterType: null, entitiesSidebarFilterSubType: null });
                }}
            />
            <FilterChip
                label={filterSubType ? capitalize(filterSubType) : 'Any Subtype'}
                active={!!filterSubType}
                icon={filterSubType || null}
                color={filterSubType ? colors?.cyan : null}
                colors={colors}
                onClick={selectSubType}
                onClear={() => {
                    const updateUI = useStateStore.getState().updateUI;
                    updateUI({ entitiesSidebarFilterSubType: null });
                }}
            />
        </Row>

        {/* Tags row */}
        <Row style={{gap: 4, alignItems: 'flex-start'}}>
            <div style={{fontSize: '0.7em', color: colors?.text_dark, width: 48, flexShrink: 0, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px', paddingTop: 3}}>Tags</div>
            <Row style={{flexWrap: 'wrap', gap: 3, flexGrow: 1, alignItems: 'center'}}>
                {filterTags?.map(tag => (
                    <FilterTagChip key={tag} tag={tag} colors={colors} onRemove={removeTag} />
                ))}
                <Icon value='add' size='0.85em' hvBg={colors?.bg} 
                    style={{padding: 3, borderRadius: 3, border: `1px dashed ${colors?.text_dark}33`}}
                    onClick={selectTag} />
            </Row>
        </Row>

        {/* Clear all */}
        {hasAnyFilter && (
            <Row style={{justifyContent: 'flex-end'}}>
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
                    <Icon value='close' size='0.7em' color={colors?.red} style={{padding: 0}} />
                    <span>Clear Filters</span>
                </Row>
            </Row>
        )}
    </Column>
};








const EntitiesSidebarDeleted = ({ colors }) => {
    const openMenu = useMenuStore.getState().openRoot;

    const hardDelete = useCallback((e) => {
        openMenu('hard-delete-entity-menu', {
            type: 'hard-delete-entity-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            anchorRect: e.target.getBoundingClientRect(),
            deleteAll: true
        });
    }, [openMenu]);


    const restoreAll = useCallback(() => {
        // all entities with deleted_at NOT null
        const allIds = useEntitiesStore.getState().allIds;
        const byId = useEntitiesStore.getState().byId;
        const restore = useEntitiesStore.getState().restore;

        const toRestore = allIds.filter(id => {
            const ent = byId[id];
            return ent?.deleted_at;
        });

        restore(toRestore);
    }, []);




    return <Row style={{background: colors?.bg3, alignItems: 'center', gap: 2, padding: 2}}>
        <b style={{marginLeft: 10}}>Deleted</b>
        <GSpacer />
        <Icon label='Restore All' bg={colors?.bg2} hvBg={colors?.bg} color={colors?.green} style={{padding: '5px 10px 5px 5px', borderRadius: 3}} 
            onClick={restoreAll} />
        <Icon label='Empty Trash' bg={colors?.bg2} hvBg={colors?.bg} color={colors?.red} style={{padding: '5px 10px 5px 5px', borderRadius: 3}} 
            onClick={hardDelete}/>
    </Row>
};










export default EntitiesSidebar