import React, { useCallback, useMemo, useState } from 'react'
import { Column, GSpacer, Icon, Row } from '../../common/dom'
import { useConfigStore } from '../../stores/useConfigStore'
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { useMenuStore } from '../../stores/useMenuStore';
import { capitalize, clearStores, copyTextToClipboard } from '../../utils/helpers';
import { useProjectStore } from '../../stores/useProjectStore';
import { useLegalStore } from '../../stores/useLegalStore';
import { useEntitiesStore } from '../../stores/useEntitiesStore';
import { useRelationsStore } from '../../stores/useRelationsStore';
import { useDocumentsStore } from '../../stores/useDocumentsStore';






function SettingsSidebar({ colors }) {
    const openMenu = useMenuStore.getState().openRoot;
    const project = useProjectStore((s) => s.project);
    const clientId = useConfigStore((s) => s.config?.clientId);
    const [showProjectId, setShowProjectId] = useState(false);
    const [showClientId, setShowClientId] = useState(false);
    const [copyClientSuccess, setCopyClientSuccess] = useState(false);
    const [copyProjectSuccess, setCopyProjectSuccess] = useState(false);

    const updateConfig = useConfigStore((s) => s.update);
    const ui = useUIState();





    const onCloseProject = useCallback(() => {
        updateConfig({ lastOpenedProjectPath: null });
        window.api.project.close();
        clearStores();
    }, [updateConfig]);



    const hiddenProjectId = useMemo(() => {
        if (!project?.id) return 'none';
        // replace all non "-" characters with "*"
        let temp = project.id.replace(/[^-]/g, '•');
        temp = temp.replaceAll('-', '•');
        return temp;
    }, [project?.id]);

    const hiddenClientId = useMemo(() => {
        if (!clientId) return 'none';
        // replace all non "-" characters with "*"
        let temp = clientId.replace(/[^-]/g, '•');
        temp = temp.replaceAll('-', '•');
        return temp;
    }, [clientId]);


    const copyProjectIdToClipboard = useCallback(() => {
        // copy to clipboard
        copyTextToClipboard(project?.id);
        setCopyProjectSuccess(true);
        setTimeout(() => {
            setCopyProjectSuccess(false);
        }, 3000);

    }, [project?.id]);

    const copyClientIdToClipboard = useCallback(() => {
        // copy to clipboard
        copyTextToClipboard(clientId);
        setCopyClientSuccess(true);
        setTimeout(() => {
            setCopyClientSuccess(false);
        }, 3000);

    }, [clientId]);


    return <Column style={{flexGrow: 1, gap: 5, overflow: 'hidden auto'}}>
        <Column style={{margin: '0px 10px 0px 10px', fontSize: '0.9em', padding: '5px 10px', background: colors?.bg2, borderRadius: 5, gap: 2}}>
            <Row>
                <div style={{ color: colors?.text }}>Project ID</div>
                <GSpacer />
                <Icon value={copyProjectSuccess ? 'check' : 'copy'} title='Copy Project ID' color={copyProjectSuccess && colors?.green} onClick={copyProjectIdToClipboard} />
                <Icon value={showProjectId ? 'visible' : 'hidden'} style={{marginLeft: 5}} onClick={() => setShowProjectId(prev => !prev)} 
                    fillOnHover={true} selected={showProjectId} title='Show Project ID' />
            </Row>

            <Row>
                <GSpacer />

                {showProjectId
                    ? <div style={{fontSize: '0.9em'}}>{project?.id ?? 'Unknown'}</div>
                    : <div>{hiddenProjectId}</div>}

            </Row>
        </Column>


        <Column style={{margin: '0px 10px 0px 10px', fontSize: '0.9em', padding: '5px 10px', background: colors?.bg2, borderRadius: 5, gap: 2}}>
            <Row>
                <div style={{ color: colors?.text }}>Client ID</div>
                <GSpacer />
                <Icon value={copyClientSuccess ? 'check' : 'copy'} title='Copy Client ID' color={copyClientSuccess && colors?.green} onClick={copyClientIdToClipboard} />
                <Icon value={showClientId ? 'visible' : 'hidden'} style={{marginLeft: 5}} onClick={() => setShowClientId(prev => !prev)} 
                    fillOnHover={true} selected={showClientId} title='Show Client ID' />
            </Row>

            <Row>
                <GSpacer />

                {showClientId
                    ? <div style={{fontSize: '0.9em'}}>{clientId ?? 'Unknown'}</div>
                    : <div>{hiddenClientId}</div>}

            </Row>
        </Column>

        <div style={{margin: '20px 40px', borderTop: `1px solid ${colors?.bg3}`, width: 'calc(100% - 80px)'}} />

        <RunSequenceOnLoadPicker colors={colors} />

        <div style={{margin: '20px 40px', borderTop: `1px solid ${colors?.bg3}`, width: 'calc(100% - 80px)'}} />

        <Column style={{margin: '0 10px', gap: 2}}>
            <Icon value='lock' label='Privacy Policy' flip={true}
                size='0.85em' style={{borderRadius: 5, padding: '4px 10px', background: colors?.bg2}}
                hvBg={colors?.bg3} onClick={() => useLegalStore.getState().open('privacy')} />
            <Icon value='gavel' label='Terms of Service' flip={true}
                size='0.85em' style={{borderRadius: 5, padding: '4px 10px', background: colors?.bg2}}
                hvBg={colors?.bg3} onClick={() => useLegalStore.getState().open('terms')} />
        </Column>

        
        <GSpacer />

        <Row style={{background: colors?.bg2, padding: 5, justifyContent: 'center', borderTop: `2px solid ${colors?.bg}`}}>
            <Icon value='close' label='Close Project' onClick={onCloseProject} flip={true}
                size='1em' border={`1px solid ${colors?.red}`} style={{borderRadius: 5, padding: '2px 10px'}} 
                color={colors?.red} hvColor={colors?.bg} bg={colors?.bg3} hvBg={colors?.red}/>
        </Row>
    </Column>
};






const Item = ({label, value, colors, onSelect}) => {

    const handleClick = useCallback((e) => {
        if (onSelect) {
            onSelect(e);
        }
    }, [onSelect]);

    return <Row style={{justifyContent: 'space-between', overflow: 'hidden', borderRadius: 5, background: colors?.bg2, margin: '0px 10px', alignItems: 'center', fontSize: '0.9em', flexShrink: 0}}>
        <div style={{marginLeft: 10, color: colors?.text}}>{label}</div>
        <Icon value='down' flip={true} label={value} style={{padding: 5, borderLeft: `2px solid ${colors?.bg1}`}} iconSize='1.4em' onClick={handleClick} />
        
    </Row>
}


const ItemLR = ({label, value, colors, onSelect}) => {
    const [hover, setHover] = useState(null);

    const handleClick = useCallback((e) => {
        if (onSelect) {
            onSelect(e);
        }
    }, [onSelect]);

    return <Row style={{justifyContent: 'space-between', overflow: 'hidden', flexShrink: 0, borderRadius: 5, background: colors?.bg2, margin: '0px 10px', alignItems: 'center', fontSize: '0.9em'}}>
        

        <div style={{marginLeft: 10, color: colors?.text}}>{label}</div>

        <Row className='transition' style={{alignItems: 'center', color: colors?.text_dark, borderLeft: `2px solid ${colors?.bg1}`, padding: 5, cursor: 'pointer'}} onClick={handleClick} onMouseEnter={() => setHover('icons')} onMouseLeave={() => setHover(null)}>
            <Icon value='left' iconSize='1.4em' />
            <div style={{color: hover === 'icons' ? colors?.text : colors?.text_dark, marginRight: 5}}>{value}</div>
            <Icon value='right' iconSize='1.4em' />
        </Row>
        
    </Row>
}



const RunSequenceOnLoadPicker = ({ colors }) => {
    const entitiesById = useEntitiesStore((s) => s.byId);
    const entitiesAllIds = useEntitiesStore((s) => s.allIds);
    const relationsById = useRelationsStore((s) => s.byId);
    const relationsAllIds = useRelationsStore((s) => s.allIds);
    const docsById = useDocumentsStore((s) => s.byId);
    const docsAllIds = useDocumentsStore((s) => s.allIds);

    const runSequenceOnLoad = useProjectStore((s) => s.project?.runSequenceOnLoad);
    const updateProject = useProjectStore((s) => s.update);

    const sequenceOptions = useMemo(() => {
        const allItems = [
            ...entitiesAllIds.map(id => entitiesById[id]),
            ...relationsAllIds.map(id => relationsById[id]),
            ...docsAllIds.map(id => docsById[id]),
        ].filter(Boolean);

        const result = [];
        allItems.forEach(item => {
            (item?.data?.sections || [])
                .filter(s => s.type === 'sequence')
                .forEach(section => {
                    result.push({
                        entityId: item.id,
                        sectionId: section.id,
                        entityName: item.name || item.title || 'Untitled',
                        sectionTitle: section.name || 'Sequence',
                        label: `${item.name || item.title || 'Untitled'} › ${section.name || 'Sequence'}`,
                        value: `${item.id}::${section.id}`,
                        icon: 'sequence',
                    });
                });
        });
        return result;
    }, [entitiesById, entitiesAllIds, relationsById, relationsAllIds, docsById, docsAllIds]);

    const selected = useMemo(() => {
        if (!runSequenceOnLoad?.sectionId) return null;
        return sequenceOptions.find(
            o => o.entityId === runSequenceOnLoad.entityId && o.sectionId === runSequenceOnLoad.sectionId
        ) || null;
    }, [runSequenceOnLoad, sequenceOptions]);

    const openPicker = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('run-sequence-on-load-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            anchorRect: e.target.getBoundingClientRect(),
            collection: sequenceOptions.length > 0
                ? sequenceOptions
                : [{ label: 'No sequences found in project', disabled: true, value: null }],
            onRemove: selected ? () => updateProject({ runSequenceOnLoad: null }) : undefined,
            onSelect: (item) => {
                if (!item?.value) return;
                const [entityId, sectionId] = item.value.split('::');
                updateProject({ runSequenceOnLoad: { entityId, sectionId } });
            },
        });
    }, [sequenceOptions, selected, updateProject]);

    return (
        <Column style={{ margin: '0px 10px', gap: 2 }}>
            <Row
                style={{
                    justifyContent: 'space-between',
                    overflow: 'hidden',
                    borderRadius: selected ? '5px 5px 0 0' : 5,
                    background: selected ? colors?.bg3 : colors?.bg2,
                    alignItems: 'center',
                    fontSize: '0.9em',
                    cursor: 'pointer',
                }}
                onClick={openPicker}
            >
                <div style={{ marginLeft: 10, color: colors?.text }}>Run Sequence on Load</div>
                <Icon value='down' iconSize='1.2em' style={{ padding: 5, borderLeft: `2px solid ${colors?.bg1}` }} 
                    hvBg={colors?.bg3} />
            </Row>

            {selected && (
                <Row style={{
                    background: colors?.bg2,
                    borderRadius: '0 0 5px 5px',
                    fontSize: '0.9em',
                    color: colors?.text_dark,
                    gap: 6,
                    alignItems: 'center',
                }}>
                    <Icon value='sequence' size='1em' colored={colors?.violet} style={{padding: '5px 5px 5px 10px'}} fillOnHover={true} selected={true} />
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexGrow: 1 }}>
                        {selected.label}
                    </div>
                    <Icon value='close' size='1em' color={colors?.red} hvBg={colors?.bg3}
                        style={{ padding: 5, borderLeft: `2px solid ${colors?.bg1}`, flexShrink: 0 }}
                        onClick={(e) => { e.stopPropagation(); updateProject({ runSequenceOnLoad: null }); }}
                        title='Clear' />
                </Row>
            )}
        </Column>
    );
};


export default SettingsSidebar