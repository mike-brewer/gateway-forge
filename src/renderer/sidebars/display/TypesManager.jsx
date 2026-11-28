import { useCallback, useMemo, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import { useStateStore } from "../../stores/useStateStore"
import { useTypesStore } from "../../stores/useTypesStore";
import { capitalize } from "../../utils/helpers";
import { ColorInput, Input } from "../../common/input";
import { useMenuStore } from "../../stores/useMenuStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useRelationsStore } from "../../stores/useRelationsStore";








export const TypesManager = ({ colors }) => {
    const tab = useStateStore((s) => s.state?.ui?.typesTab);
    const updateUI = useStateStore((s) => s.updateUI);

    const types = useTypesStore((s) => s.types);

    const updateTypes = useTypesStore((s) => s.updateTypes);

    const updateType = useCallback((type, patch) => {
        if (!tab || tab === 'entity') {
            let newEntityPatch = { 
                ...types?.entity, 
                [type]: { 
                    ...types?.entity?.[type], 
                    ...patch 
                } 
            };
            updateTypes({ entity: newEntityPatch });
        } else 
        if (tab === 'relation') {
            let newRelationPatch = { 
                ...types?.relation, 
                [type]: { 
                    ...types?.relation?.[type], 
                    ...patch 
                } 
            };
            updateTypes({ relation: newRelationPatch });
        }
    }, [updateTypes, types, tab]);


    const updateSubType = useCallback((type, subtype, patch) => {
        if (!type || !subtype) return;

        const bucketKey = (!tab || tab === "entity") ? "entity" : "relation";
        const bucket = types?.[bucketKey] || {};

        const typeObj = bucket?.[type] || {};
        const subtypes = typeObj?.subtypes || {};

        const nextSubtypes = {
            ...subtypes,
            [subtype]: {
            ...(subtypes?.[subtype] || {}),
            ...patch,
            },
        };

        const nextTypeObj = {
            ...typeObj,
            subtypes: nextSubtypes,
        };

        const nextBucket = {
            ...bucket,
            [type]: nextTypeObj,
        };

        updateTypes({ [bucketKey]: nextBucket });
    }, [updateTypes, types, tab]);



    const removeType = useCallback((type) => {
        if (!type) return;

        const remove = useTypesStore.getState().removeType;
        remove(tab || 'entity', type);
    }, [updateTypes, types, tab]);

    const removeSubType = useCallback((type, subtype) => {
        if (!type || !subtype) return;

        const remove = useTypesStore.getState().removeSubtype;
        remove(tab || 'entity', type, subtype);
    }, [updateTypes, types, tab]);



    return <Column style={{flexGrow: 1, padding: 10}}>
        <Row style={{borderRadius: 5, background: colors?.bg2, overflow: 'hidden'}}>
            <Icon value='entity' label='Entities' style={{flexGrow: 1, padding: '5px'}} hvBg={colors?.bg3} 
                fillOnHover={true} selected={(!tab || tab === 'entity')} onClick={() => updateUI({ typesTab: 'entity' })} />
            <Icon value='relation' label='Relations' style={{flexGrow: 1, padding: '5px'}} hvBg={colors?.bg3} 
                fillOnHover={true} selected={tab === 'relation'} onClick={() => updateUI({ typesTab: 'relation' })} />
        </Row>

        <Row style={{justifyContent: 'space-between', margin: 10}}>
            <div style={{cursor: 'pointer', textDecoration: 'underline', opacity: 0.5, fontSize: '0.85em', margin: 'auto'}}
                onClick={() => window.api?.window?.openExternal?.('https://fonts.google.com/icons')}>
                https://fonts.google.com/icons
            </div>
        </Row>


        <TypesCollection types={types?.[tab || 'entity']} code={tab || 'entity'} colors={colors} 
            updateType={updateType} updateSubType={updateSubType} 
            removeType={removeType} removeSubType={removeSubType} 
        />
    </Column>
}







const ENSURE_RELATION_TYPES = [];


const TypesCollection = ({types, code, colors, updateType, updateSubType, removeType, removeSubType}) => {
    const [addingType, setAddingType] = useState(false);
    const [newType, setNewType] = useState('');


    const lvl1 = useMemo(() => {
        let arr = Object.keys(types || {});
        const savedSet = new Set(arr);
        if (code === 'entity') {
            // Filter or modify arr for entity types if needed
            let allEntityTypes = Object.keys(useEntitiesStore.getState().byType || {});
            // ensure all types from entities are in arr
            allEntityTypes.forEach((t) => {
                if (!arr.includes(t)) {
                    arr.push(t);
                }
            });
        } else if (code === 'relation') {
            // Filter or modify arr for relation types if needed
            let allRelationTypes = Object.keys(useRelationsStore.getState().byType || {});
            // ensure all types from relations are in arr
            allRelationTypes.forEach((t) => {
                if (!arr.includes(t)) {
                    arr.push(t);
                }
            });
            // ensure types from ENSURE_RELATION_TYPES are in arr
            ENSURE_RELATION_TYPES.forEach((t) => {
                if (!arr.includes(t)) {
                    arr.push(t);
                }
            });
        };

        return arr.sort((a, b) => a.localeCompare(b)).map((t) => ({ type: t, isSaved: savedSet.has(t) }));
    }, [types]);


    const addNewType = useCallback(() => {
        if (!newType) return;
        let t = newType.trim().toLowerCase().replaceAll(' ', '_');
        updateType(t, { color: '' });
        setNewType('');
        setAddingType(false);
    }, [newType, updateType]);



    return <Column style={{gap: 2, margin: 10, overflow: 'hidden', borderRadius: 5}}>
        {lvl1?.map(({ type, isSaved }) => <TypeItem
            key={'type-'+type}
            type={type}
            isSaved={isSaved}
            color={types?.[type]?.color}
            icon={types?.[type]?.icon}
            subtypes={types?.[type]?.subtypes}
            colors={colors}
            updateType={updateType}
            updateSubType={updateSubType}
            removeType={removeType}
            removeSubType={removeSubType}
        />)}
        <Row style={{marginTop: 5}}>
            {!addingType && <Icon label='Add Type' value='add' style={{padding: '2px 10px 2px 5px', borderRadius: 5}}
                bg={colors?.bg2} hvBg={colors?.bg3} onClick={() => setAddingType(true)} />}

            {addingType && <Row style={{gap: 5, alignItems: 'center', flexGrow: 1}}>
                <Icon value='go_back' size='1.2em' color={colors?.red} onClick={() => setAddingType(false)} />
                <Input style={{flexGrow: 1}} placeholder='New type name' value={newType} onChange={setNewType} />
                <Icon value='save' size='1.2em' color={newType && colors?.green} onClick={addNewType} />
            </Row>}
            {!addingType && <GSpacer />}
        </Row>
    </Column>
}



const TypeItem = ({ type, isSaved, color, icon, subtypes, colors, updateType, updateSubType, removeType, removeSubType }) => {
    const [open, setOpen] = useState(false);
    const [hover, setHover] = useState(false);
    const [addingSubType, setAddingSubType] = useState(false);
    const [newSubType, setNewSubType] = useState('');

    const lvl2 = useMemo(() => {
        return Object.keys(subtypes || {})
            .sort((a, b) => a.localeCompare(b));
    }, [subtypes]);


    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    !isSaved && { label: 'Save type', icon: 'save', color: colors?.yellow, action: () => {
                        updateType(type, { color: color || '' });
                        closeMenu('custom-menu');
                    }},
                    { label: 'Set Icon', icon: '', action: () => {
                        closeMenu('custom-menu');
                        openMenu('custom-icon-menu', {
                            type: 'custom-icon-menu',
                            position: {
                                x: e.clientX,
                                y: e.clientY
                            },
                            value: icon,
                            onSave: (iconKey) => {
                                updateType(type, { icon: iconKey });
                                closeMenu('custom-icon-menu');
                            }
                        });
                    }},
                    icon && { label: 'Remove Icon', icon: 'close', action: () => {
                        updateType(type, { icon: '' });
                        closeMenu('custom-menu');
                    }}
                ]},
                { bottomBorder: false, options: [
                    { label: 'Remove', icon: 'delete', color: colors?.red, action: () => {
                        // remove type from types
                        removeType(type);
                        closeMenu('custom-menu');
                    }}
                ]}
            ]
        })
    }, [type, isSaved, color, icon, updateType, colors, removeType]);


    const addNewSubType = useCallback(() => {
        if (!newSubType) return;
        let t = newSubType.trim().toLowerCase().replaceAll(' ', '_');
        updateSubType(type, t, { color: '' });
        setNewSubType('');
        setAddingSubType(false);
    }, [newSubType, type, updateSubType]);


    return <Column style={{gap: 2, overflow: 'hidden'}}>
        <Row style={{background: (hover || open) ? colors?.bg3 : isSaved ? colors?.bg2 : `${colors?.yellow}18`, color: (hover || open) ? colors?.text : colors?.text_dark, overflow: 'hidden', alignItems: 'center', cursor: 'pointer', transition: 'background 0.2s, color 0.2s'}}
                onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onClick={() => setOpen(prev => !prev)}>
            <Icon icon={icon} value={type} style={{marginLeft: 5, maxWidth: 22}} size='1.1em' selected={hover || open} fillOnHover={true} />
            <div style={{padding: '0px 5px', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap'}}>{capitalize(type)}</div>
            {!isSaved && <div style={{width: 6, height: 6, borderRadius: '50%', background: colors?.yellow, marginLeft: 2, flexShrink: 0, opacity: 0.8}} title='Unsaved type — not in types.json' />}
            <GSpacer />

            {lvl2?.length > 0 && <div style={{fontSize: '0.9em', marginRight: 5}}>{lvl2?.length}</div>}
            <Icon value='options' size='1.1em' style={{marginRight: 5}} onClick={openOptions} />
            <div style={{borderLeft: `2px solid ${colors?.bg1}`, height: '100%'}} />
            <ColorInput height={25} width={30} value={color}
                onBlur={(hex) => updateType(type, { color: hex })} 
                onSelect={(col) => updateType(type, { color: col })} />
        </Row>

        {open && <Column style={{margin: '0px 0px 5px 15px', gap: 2, overflow: 'hidden'}}>
            {lvl2?.map((subtype, i) => <SubTypeItem 
                key={'subtype-'+i}
                type={type}
                subtype={subtype}
                color={subtypes?.[subtype]?.color}
                icon={subtypes?.[subtype]?.icon}
                colors={colors}
                updateSubType={updateSubType}
                removeSubType={removeSubType}
            />)}
            <Row style={{marginTop: 5}}>
                {!addingSubType && <GSpacer />}

                {!addingSubType && <Icon label='Sub-Type' value='add' style={{padding: '2px 10px 2px 5px', borderRadius: 5}}
                    bg={colors?.bg2} hvBg={colors?.bg3} onClick={() => setAddingSubType(true)} />}

                {addingSubType && <Row style={{gap: 5, alignItems: 'center', flexGrow: 1}}>
                    <Icon value='go_back' size='1.2em' color={colors?.red} onClick={() => setAddingSubType(false)} />
                    <Input style={{flexGrow: 1}} placeholder='New sub-type name' value={newSubType} onChange={setNewSubType} />
                    <Icon value='save' size='1.2em' color={newSubType && colors?.green} onClick={addNewSubType} />
                </Row>}
            </Row>
        </Column>}
    </Column>
};





const SubTypeItem = ({ type, subtype, color, icon, colors, updateSubType, removeSubType }) => {



    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Set Icon', icon: '', action: () => {
                        closeMenu('custom-menu');
                        openMenu('custom-icon-menu', {
                            type: 'custom-icon-menu',
                            position: {
                                x: e.clientX,
                                y: e.clientY
                            },
                            value: icon,
                            onSave: (iconKey) => {
                                updateSubType(type, subtype, { icon: iconKey });
                                closeMenu('custom-icon-menu');
                            }
                        });
                    }},
                    icon && { label: 'Remove Icon', icon: 'close', action: () => {
                        updateSubType(type, subtype, { icon: '' });
                        closeMenu('custom-menu');
                    }}
                ]},

                { bottomBorder: false, options: [
                    { label: 'Remove', icon: 'delete', color: colors?.red, action: () => {
                        removeSubType(type, subtype);
                        closeMenu('custom-menu');
                    }}
                ]}
            ]
        })
    }, [type, updateSubType, colors, subtype, removeSubType]);


    return <Row style={{background: colors?.bg2, overflow: 'hidden', alignItems: 'center'}}>
        <Icon icon={icon} value={subtype} style={{marginLeft: 5, maxWidth: 22}} />
        <div style={{padding: '0px 5px', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap'}}>{capitalize(subtype)}</div>
        <GSpacer />
        <Icon value='options' size='1.1em' style={{marginRight: 5}} onClick={openOptions} />
        <div style={{borderLeft: `2px solid ${colors?.bg1}`, height: '100%'}} />
        <ColorInput height={25} width={30} value={color}
            onBlur={(hex) => updateSubType(type, subtype, { color: hex })}
            onSelect={(col) => updateSubType(type, subtype, { color: col })}  />
    </Row>
}