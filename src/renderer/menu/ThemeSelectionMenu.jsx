import { useCallback } from "react";
import { useThemeStore } from "../stores/useThemeStore"
import { MenuOption, MenuSection } from "./MenuComponents"



export const ThemeSelectionMenu = ({ menu, onClose, colors }) => {
    const themes = useThemeStore((s) => s.themes);
    const activeTheme = useThemeStore((s) => s.activeTheme);
    const handleSelect = useCallback((theme) => {
        menu?.onSelectTheme(theme);
        onClose();
    }, [onClose]);

    themes?.sort((a, b) => a?.name?.localeCompare(b?.name));


    return <MenuSection colors={colors}>
        {themes?.map((theme, i) => <MenuOption label={theme?.name || 'Untitled Theme'} key={'theme-'+i}
            action={() => handleSelect(theme)} colors={colors}
            selected={activeTheme?.id === theme?.id}
        />)}
    </MenuSection>
}