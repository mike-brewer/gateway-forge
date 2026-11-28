import { useCallback } from "react";
import { MenuOption, MenuSection } from "./MenuComponents"



export const WorkspaceSelectionMenu = ({ menu, onClose, colors }) => {
    
    const onSelect = useCallback((workspace) => {
        menu?.onSelectWorkspace?.(workspace);
        onClose();
    }, [onClose, menu?.onSelectWorkspace]);


    return <>
        {/* Writing */}
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Editor' icon='editor' colors={colors} action={() => onSelect('editor')} selected={menu?.selectedWorkspace === 'editor'} />
        </MenuSection>

        {/* Time */}
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Calendar' icon='calendar' colors={colors} action={() => onSelect('calendar')} selected={menu?.selectedWorkspace === 'calendar'} />
            <MenuOption label='Timeline' icon='timeline' colors={colors} action={() => onSelect('timeline')} selected={menu?.selectedWorkspace === 'timeline'} />
        </MenuSection>

        {/* Space */}
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Cartography' icon='cartography' colors={colors} action={() => onSelect('cartography')} selected={menu?.selectedWorkspace === 'cartography'} />
            <MenuOption label='Canvas' icon='canvas' colors={colors} action={() => onSelect('canvas')} selected={menu?.selectedWorkspace === 'canvas'} />
        </MenuSection>

        {/* Relational */}
        <MenuSection bottomBorder={true} colors={colors}>
            <MenuOption label='Network' icon='network' colors={colors} action={() => onSelect('network')} selected={menu?.selectedWorkspace === 'network'} />
        </MenuSection>

        <MenuSection colors={colors}>
            <MenuOption label='AI' icon='ai' colors={colors} action={() => onSelect('ai')} selected={menu?.selectedWorkspace === 'ai'} />
        </MenuSection>
    </>;
}