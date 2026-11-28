import { useCallback, useMemo, useState } from "react";
import { useTypesStore } from "../stores/useTypesStore";
import { MenuOption, MenuSection } from "./MenuComponents";
import { capitalize } from "../utils/helpers";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useNotificationStore } from "../stores/useNotificationStore";
import { CALENDAR_TEMPLATES } from "../workspaces/calendar/utils/calendarTemplates";



export const EntityCreationMenu = ({ menu, onClose, colors }) => {
    const types = useTypesStore((s) => s.types);
    const createEntity = useEntitiesStore((s) => s.create);
    const notify = useNotificationStore((s) => s.notify);
    const [type, setType] = useState(null);

    const resolveColor = useCallback((colorValue) => {
        if (!colorValue) return null;
        if (colorValue.startsWith('#')) return colorValue;
        return colors?.[colorValue] || colors?.blue || "#367aceff";
    }, [colors]);

    const getTypeColor = useCallback((typeId) => {
        const typeColor = types?.entity?.[typeId]?.color;
        return resolveColor(typeColor);
    }, [types, resolveColor]);

    const getSubtypeColor = useCallback((typeId, subtypeId) => {
        const subtypeColor = types?.entity?.[typeId]?.subtypes?.[subtypeId]?.color;
        return resolveColor(subtypeColor) || getTypeColor(typeId);
    }, [types, resolveColor, getTypeColor]);

    const lvl1 = useMemo(() => {
        let arr = Object.keys(types?.entity) || [];
        arr.sort((a, b) => a.localeCompare(b));
        return arr;
    }, [types]);

    const lvl2 = useMemo(() => {
        let arr = [];
        if (type) {
            arr = Object.keys(types?.entity?.[type]?.subtypes || {});
            arr.sort((a, b) => a.localeCompare(b));
        }

        return arr;
    }, [types, type]);



    const handleCreateCalendar = useCallback((template) => {
        const payload = {
            type: 'calendar',
            name: template ? template.label : 'New Calendar',
            ...(template ? { data: template.build() } : {}),
        };
        createEntity(payload).then((created) => {
            if (created) notify({
                type: 'success',
                message: `Created calendar: ${created.name}`,
            });
            menu?.onCreateEntity?.(created);
            if (!menu?.doNotClose) onClose();
        }).catch((err) => {
            console.error('Error creating calendar:', err);
            notify({ type: 'error', message: 'Failed to create calendar' });
            if (!menu?.doNotClose) onClose();
        });
    }, [createEntity, menu, onClose, notify]);

    const handleCreate = useCallback((_type, _subtype) => {
        let newEnt = {
            name: `Unknown ${capitalize(_subtype || _type)}`,
            type: _type,
            subtype: _subtype || null,
        };
        createEntity(newEnt).then((created) => {
            if (created) notify({ 
                type: 'success', 
                message: `Created ${_subtype ? capitalize(_subtype) : capitalize(_type)}: ${created.name}` 
            });
            menu?.onCreateEntity?.(created);
            if (!menu?.doNotClose) {
                onClose();
            };
        }).catch((err) => {
            console.error("Error creating entity:", err);
            notify({ 
                type: 'error', 
                message: `Failed to create ${_subtype ? capitalize(_subtype) : capitalize(_type)}` 
            });
            if (!menu?.doNotClose) {
                onClose();
            };
        })
    }, [createEntity, menu, onClose, notify]);


    return <>
        {!type && <>
            <MenuSection bottomBorder={true} colors={colors}>
                <MenuOption 
                    index={0}
                    label='Entity' 
                    icon='entity'
                    colors={colors} 
                    action={() => handleCreate('entity')}
                />
                <MenuOption 
                    index={1}
                    label='Folder' 
                    icon='add_folder'
                    colors={colors} 
                    action={() => handleCreate('folder')}
                />
            </MenuSection>
            {!menu?.noCalendar && <MenuSection bottomBorder={true} colors={colors}>
                <MenuOption 
                    index={2}
                    label='Calendar' 
                    icon='calendar'
                    icon2='right' 
                    colors={colors}
                    action={() => setType('calendar')}
                    action2={() => setType('calendar')}
                />
            </MenuSection>}
            <MenuSection colors={colors}>
                {lvl1.map((type, i) => (
                    <MenuOption
                        index={3 + i} 
                        key={type}
                        label={capitalize(type)}
                        icon={type}
                        icon2={'right'}
                        iconColor={getTypeColor(type)}
                        colors={colors}
                        action={() => handleCreate(type)}
                        action2={() => setType(type)}
                    />
                ))}
            </MenuSection>
        </>}

        {type && <>
            <MenuSection bottomBorder={true} colors={colors} bg={colors?.bg2}>
                <MenuOption 
                    label='Back'
                    icon='go_back'
                    colors={colors}
                    color={colors?.red}
                    action={() => setType(null)}
                    hvBg={colors?.bg3}
                />
            </MenuSection>
        </>}


        {type && type !== 'calendar' && <>
            <MenuSection colors={colors}>
                {lvl2?.map((subtype, i) => (
                    <MenuOption 
                        index={i}
                        key={subtype}
                        label={capitalize(subtype)}
                        icon={subtype}
                        backupIcon={type}
                        iconColor={getSubtypeColor(type, subtype)}
                        colors={colors}
                        action={() => handleCreate(type, subtype)}
                    />
                ))}

            </MenuSection>
        
        </>}

        {type === 'calendar' && <>
            <MenuSection bottomBorder={true} colors={colors}>
                <MenuOption
                    index={0}
                    label='Blank'
                    icon='add'
                    colors={colors}
                    action={() => handleCreateCalendar(null)}
                />
            </MenuSection>
            <MenuSection colors={colors}>
                {CALENDAR_TEMPLATES.map((tmpl, i) => (
                    <MenuOption
                        index={i + 1}
                        key={tmpl.key}
                        label={tmpl.label.replace(/\bCalendar\b/i, '').replace(/\bof\s+/i, '').trim()}
                        icon='calendar'
                        colors={colors}
                        action={() => handleCreateCalendar(tmpl)}
                    />
                ))}
            </MenuSection>
        </>}
    
    </>
};