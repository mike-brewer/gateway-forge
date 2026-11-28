import { useCallback, useMemo } from "react";
import { useRelationsStore } from "../stores/useRelationsStore";
import { capitalize } from "../utils/helpers";
import { MenuOption, MenuSection } from "./MenuComponents";
import { useTypesStore } from "../stores/useTypesStore";


const EMPTY_OBJECT = Object.freeze({});

export const RelationTypeSelectionMenu = ({ menu, colors, onClose }) => {
    const types = useTypesStore((s) => s.types);
    const relationsByType = useRelationsStore((s) => s.byType);
    

    const collection = useMemo(() => {
        const arr = Object.keys(types?.relation || EMPTY_OBJECT);

        // Mirror Display Relation Types: include relation types currently in use.
        Object.keys(relationsByType || EMPTY_OBJECT).forEach((type) => {
            if (!arr.includes(type)) arr.push(type);
        });

        // if menu.ensureTypes is provided, ensure that those types are included
        if (menu?.ensureTypes) {
            menu.ensureTypes.forEach((type) => {
                if (!arr.includes(type)) {
                    arr.push(type);
                }
            });
        };

        arr.sort((a, b) => a.localeCompare(b));
        return arr?.map((type) => ({
            id: type,
            name: capitalize(type)
        }))
    }, [types?.relation, relationsByType, menu?.ensureTypes]);

    const onSelect = useCallback((type) => {
        menu.onSelectType(type);
        onClose();
    }, [menu, onClose]);


    return <>
        <MenuSection colors={colors}>
            {collection.map((item) =>
                <MenuOption key={'relation-type-' + item.id} colors={colors}
                    label={item.name} action={() => onSelect(item.id)} 
                    selected={menu.selectedRelationType === item.id} />
            )}
        </MenuSection>
    </>
};