import { MenuOption, MenuSection } from "./MenuComponents";




export const CustomMenu = ({ menu, onClose, colors }) => {


    return <>
        {menu?.sections?.map((section, sIdx) => 
            <MenuSection key={'cmenu-section-'+sIdx} colors={colors} bottomBorder={section?.bottomBorder} bg={section?.bg}>
                {section?.options?.map((option, oIdx) => 
                    option && <MenuOption key={'cmenu-option-'+oIdx} index={option?.index} colors={colors} color={option?.color}
                        label={option?.label} icon={option?.icon} icon2={option?.icon2} action={option?.action} 
                        selected={option?.selected} action2={option?.action2}
                    />
                )}
            </MenuSection>)}
    </>
};