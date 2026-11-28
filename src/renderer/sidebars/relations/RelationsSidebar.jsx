import React, { useCallback, useMemo, useState } from 'react'
import { Column, GSpacer, Icon, Row } from '../../common/dom'
import { useRelationsStore } from '../../stores/useRelationsStore'
import { useMenuStore } from '../../stores/useMenuStore';
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { Input } from '../../common/input';
import RelationsCollection from './RelationsCollection';
import { capitalize, getAllProjectTags } from '../../utils/helpers';




const containerStyle = {flexGrow: 1, overflow: 'hidden'};
const noShrinkStyle = {flexShrink: 0};


function RelationsSidebar({ colors }) {
    const openMenu = useMenuStore.getState().openRoot;
    const updateUI = useStateStore((s) => s.updateUI);
    const canEdit = true;
    const relationsSidebarView = useStateStore((s) => s.state?.ui?.relationsSidebarView || null);
    const sidebarRelationType = useStateStore((s) => s.state?.ui?.sidebarRelationType || 'contains');
    const filterTags = useStateStore((s) => s.state?.ui?.relationsSidebarFilterTags || null);
    const sortBy = useStateStore((s) => s.state?.ui?.relationsSidebarSort || null);
    const [searchString, setSearchString] = useState("");


    const selectRelationType = useCallback((e) => {
      openMenu('relation-type-select-menu', {
        type: 'relation-type-select-menu',
        anchorRect: e.target.getBoundingClientRect(),
        onSelectType: (newType) => {
          updateUI({ sidebarRelationType: newType });
        },
        ensureTypes: ['contains'],
        selectedRelationType: sidebarRelationType || 'contains',
        position: {
          x: e.clientX,
          y: e.clientY,
        },
      });
    }, [openMenu, updateUI, sidebarRelationType]);

    
    const navBarStyle = useMemo(() => ({borderTop: `2px solid ${colors?.bg}`, borderBottom: `2px solid ${colors?.bg}`, overflow: 'hidden', background: colors?.bg2, flexShrink: 0}), [colors?.bg, colors?.bg2]);


    return <Column style={containerStyle}>
      <Column style={navBarStyle}>
        <Row style={noShrinkStyle}>
            <Icon value='down' label={capitalize(sidebarRelationType || 'contains')} 
              style={{padding: '5px', borderRight: `2px solid ${colors?.bg}`}} bg={colors?.bg2} hvBg={colors?.bg3}
              flip={true} onClick={selectRelationType} iconSize='1.4em' />

            <Icon value='sort' size='1.2em' hvBg={colors?.bg3} style={{padding: 5}} 
                onClick={() => updateUI({ relationsSidebarView: relationsSidebarView === 'sort' ? null : 'sort' })}
                selected={relationsSidebarView === 'sort'} />
            <Icon value='filter' size='1.2em' hvBg={colors?.bg3} style={{padding: 5}} 
              onClick={() => updateUI({ relationsSidebarView: relationsSidebarView === 'filter' ? null : 'filter' })}
              selected={relationsSidebarView === 'filter'}
              color={(filterTags && filterTags.length > 0) ? colors?.blue : undefined} />
            <Icon value='search' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, borderRight: `2px solid ${colors?.bg}`}} 
                onClick={() => updateUI({ relationsSidebarView: relationsSidebarView === 'search' ? null : 'search' })}
                selected={relationsSidebarView === 'search'} />
            {canEdit && <Icon value='add' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, borderRight: `2px solid ${colors?.bg}`}}  onClick={() => updateUI({ relationsSidebarView: relationsSidebarView === 'create' ? null : 'create' })} 
                selected={relationsSidebarView === 'create'} />}

            <GSpacer />

            {canEdit && <Icon value='delete' size='1.2em' hvBg={colors?.bg3} style={{padding: 5, borderLeft: `2px solid ${colors?.bg}`}} selected={relationsSidebarView === 'deleted'} fillOnHover={true} 
                hvColor={colors?.red} onClick={() => updateUI({ relationsSidebarView: relationsSidebarView === 'deleted' ? null : 'deleted' })} />}

        </Row>

        {relationsSidebarView === 'sort' && <RelationsSidebarSort colors={colors} /> }
        {relationsSidebarView === 'filter' && <RelationsSidebarFilter colors={colors} filterTags={filterTags} /> }
        {relationsSidebarView === 'deleted' && <RelationsSidebarDeleted colors={colors} /> }
        {relationsSidebarView === 'search' && <RelationsSidebarSearch colors={colors} searchString={searchString} setSearchString={setSearchString} />}
        {relationsSidebarView === 'create' && <RelationsSidebarCreate colors={colors} />}

      </Column>
      <RelationsCollection colors={colors} showDeleted={relationsSidebarView === 'deleted'} searchString={searchString} sortBy={sortBy} filterTags={filterTags} />
    </Column>
};



const RelationsSidebarSort = ({ colors }) => {
  const relationsSidebarSort = useStateStore((s) => s.state?.ui?.relationsSidebarSort || null);
  const onSelect = useCallback((item) => {
    const updateUI = useStateStore.getState().updateUI;
    updateUI({ relationsSidebarSort: item });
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
        { label: 'Name (A-Z)', action: () => onSelect('name_asc') },
        { label: 'Name (Z-A)', action: () => onSelect('name_desc') },
        { label: 'Date Created (Newest)', action: () => onSelect('date_newest') },
        { label: 'Date Created (Oldest)', action: () => onSelect('date_oldest') },
        { label: 'Type (A-Z)', action: () => onSelect('type_asc') },
        { label: 'Type (Z-A)', action: () => onSelect('type_desc') },
        { label: 'Contained (Most)', action: () => onSelect('contained_most') },
        { label: 'Contained (Least)', action: () => onSelect('contained_least') },
      ]
    });
  }, [onSelect]);

  return <Row style={{padding: 5, background: colors?.bg3}}>
    <div>Sort By</div>
    <GSpacer />
    <Icon value='down' flip={true} label={capitalize(relationsSidebarSort)} bg={colors?.bg2} hvBg={colors?.bg} style={{borderRadius: 3}} 
      onClick={onSelectSort} />
  </Row>
};


const RelationsSidebarSearch = ({ colors, searchString, setSearchString }) => {

    return <Row style={{padding: 5, gap: 3, background: colors?.bg3, alignItems: 'center'}}>
        <Input placeholder='Search Relations' style={{flexGrow: 1, border: 'none'}} value={searchString || ''} onChange={setSearchString} />
        <Icon value='close' size='1.1em' onClick={() => setSearchString('')} />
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
        style={{ padding: 1, cursor: 'pointer', flexShrink: 0 }}
        onClick={(e) => { e.stopPropagation(); onRemove(tag); }} />
    </Row>;
  };


  const RelationsSidebarFilter = ({ colors, filterTags }) => {
    const selectTag = useCallback((e) => {
      const openMenu = useMenuStore.getState().openRoot;
      const currentTags = filterTags || [];

      const collection = getAllProjectTags()
        .filter(t => !currentTags.includes(t))
        .map(t => ({
          label: capitalize(t),
          action: () => {
            const updateUI = useStateStore.getState().updateUI;
            updateUI({ relationsSidebarFilterTags: [...currentTags, t] });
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
      updateUI({ relationsSidebarFilterTags: updated.length > 0 ? updated : null });
    }, [filterTags]);

    const clearAllFilters = useCallback(() => {
      const updateUI = useStateStore.getState().updateUI;
      updateUI({ relationsSidebarFilterTags: null });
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







const RelationsSidebarCreate = ({ colors }) => {
  const [source, setSource] = useState(null);
  const [target, setTarget] = useState(null);
  const openMenu = useMenuStore.getState().openRoot;
  const updateUI = useStateStore((s) => s.updateUI);
  const ui = useUIState();


  const onSelectSource = useCallback((e) => {
    e.stopPropagation();
    openMenu('select-entity-menu', {
      type: 'select-entity-menu',
      anchorRect: e.target.getBoundingClientRect(),
      position: {
        x: e.clientX,
        y: e.clientY,
      },
      onSelectEntity: (ent) => {
        setSource(ent);
      }
    });
  }, [setSource]);

  const onSelectTarget = useCallback((e) => {
    e.stopPropagation();
    openMenu('select-entity-menu', {
      type: 'select-entity-menu',
      anchorRect: e.target.getBoundingClientRect(),
      position: {
        x: e.clientX,
        y: e.clientY,
      },
      onSelectEntity: (ent) => {
        setTarget(ent);
      }
    });
  }, [setTarget]);


  const handleCreate = useCallback(() => {
    if (!source || !target) return;
    const create = useRelationsStore.getState().create;
    const deleteRelation = useRelationsStore.getState().delete;
    const relationType = ui?.sidebarRelationType || 'contains';
    const byTypeByTarget = useRelationsStore.getState().byTypeByTarget;



    // if "contains" find existing relation for the target 
    if (relationType === 'contains') {
      const existingRelations = byTypeByTarget?.contains?.[target.id] || [];
      deleteRelation(existingRelations || []);
    };

    create({
      type: relationType,
      source: source.id,
      target: target.id,
    });
    // reset
    setSource(null);
    setTarget(null);
  }, [source, target, ui?.sidebarRelationType]);


  return <Column style={{padding: 2, background: colors?.bg3, gap: 2}}>
    <Row style={{alignItems: 'center'}}>
      <div style={{marginLeft: 5, marginRight: 10, width: 50, color: source && colors?.text}}>Source</div>
      <Icon value='down' flip={true} label={source?.name || '- Source Entity -'} onClick={onSelectSource}
        style={{flexGrow: 1, borderRadius: 3, justifyContent: 'space-between', padding: '2px 5px'}} bg={colors?.bg2} hvBg={colors?.bg}/>
    </Row>
    <Row style={{alignItems: 'center'}}>
      <div style={{marginLeft: 5, marginRight: 10, width: 50, color: target && colors?.text}}>Target</div>
      <Icon value='down' flip={true} label={target?.name || '- Target Entity -'} onClick={onSelectTarget}
        style={{flexGrow: 1, borderRadius: 3, justifyContent: 'space-between', padding: '2px 5px'}} bg={colors?.bg2} hvBg={colors?.bg}/>
    </Row>
    <Row style={{gap: 2}}>
      <Icon value='close' bg={colors?.bg2} hvBg={colors?.bg} color={colors?.red} style={{padding: '2px 5px 2px 5px', borderRadius: 3}} 
          onClick={() => updateUI({ relationsSidebarView: null})}/>
      <GSpacer />
      <Icon label='Cancel' bg={colors?.bg2} hvBg={colors?.bg}  style={{padding: '2px 10px 2px 5px', borderRadius: 3}} 
          onClick={() => { setSource(null); setTarget(null); }}/>
      <Icon label='Create' bg={colors?.bg2} hvBg={colors?.bg} color={colors?.green} style={{padding: '2px 10px 2px 5px', borderRadius: 3}} 
          onClick={handleCreate}/>
    </Row>
  </Column>
}








const RelationsSidebarDeleted = ({ colors }) => {
    const openMenu = useMenuStore.getState().openRoot;

    const hardDelete = useCallback((e) => {
        openMenu('hard-delete-relation-menu', {
            type: 'hard-delete-relation-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            anchorRect: e.target.getBoundingClientRect(),
            deleteAll: true
        });
    }, [openMenu]);


    const restoreAll = useCallback(() => {
        // all relations with deleted_at NOT null
        const allIds = useRelationsStore.getState().allIds;
        const byId = useRelationsStore.getState().byId;
        const update = useRelationsStore.getState().update;

        const toRestore = allIds.filter(id => {
            const ent = byId[id];
            return ent?.deleted_at;
        });

        toRestore.forEach(id => {
          update(id, { deleted_at: null });
        })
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










export default RelationsSidebar