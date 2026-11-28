import { useMemo } from "react";
import { MenuOption, MenuSection } from "./MenuComponents"




export const SelectionMenu = ({ menu, onClose, colors }) => {


    return <>
        {menu?.onRemove && <MenuSection colors={colors} bg={colors?.bg2}>
            <MenuOption label='Remove' icon='delete' action={() => { menu?.onRemove?.(); onClose(); }} colors={colors} color={colors?.red} />
        </MenuSection>}

        <MenuSection colors={colors} >
            {menu?.collection?.map((option, index) => (
                <MenuOption key={index} 
                    label={option.disabled ? `${option.label} (${option.description || 'Coming soon'})` : option.label} 
                    icon={option.icon} 
                    icon2={option.icon2}
                    color={option.disabled ? colors?.text3 : option?.color} 
                    style={option.disabled ? { ...option?.style, opacity: 0.5, cursor: 'default' } : option?.style}
                    action={option.disabled ? undefined : () => { 
                        option?.action?.(); 
                        menu?.onSelect?.(option);
                        onClose(); 
                    }} 
                    action2={option.disabled ? undefined : option.action2}
                    colors={colors} 
                />
            ))}
        </MenuSection>
    
    </>
}