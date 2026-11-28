import { useCallback, useMemo } from 'react';
import FONTS from '../utils/json/fonts.json'
import { MenuOption, MenuSection } from './MenuComponents';
import { useUIState } from '../stores/useStateStore';


FONTS?.sort((a, b) => a.name.localeCompare(b.name)) || [];


export const FontSelectionMenu = ({ menu, onClose, colors }) => {


    const handleSelect = useCallback((e, fontId) => {
        e.stopPropagation();
        menu?.onSelectFont?.(fontId);
        onClose();
    }, [menu?.onSelectFont, onClose]);


    const handleRemove = useCallback((e) => {
        e.stopPropagation();
        menu?.onRemove?.();
        onClose();
    }, [menu?.onRemove, onClose]);


    return <>
        {menu?.onRemove && <MenuSection bottomBorder={true} colors={colors} bg={colors?.bg1}>
            <MenuOption label='Remove Font' icon='remove' colors={colors} color={colors?.red} 
                action={handleRemove} />
        </MenuSection>}

        <MenuSection colors={colors}>

            {FONTS?.map((font, i) => 
                <MenuOption 
                    key={'font-'+font?.id+'-'+i}
                    label={font?.name}
                    icon={'font'}
                    colors={colors}
                    style={{ fontFamily: font?.id }}
                    action={(e) => handleSelect(e, font.id)}
                    selected={menu?.selectedFontId === font?.id}
                />
            )}
        
        </MenuSection>
    </>
};