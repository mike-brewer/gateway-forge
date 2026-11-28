import { useCallback, useEffect } from "react";
import { useTypesStore } from "../../stores/useTypesStore";




export const useColorManagement = (colors, value, setValue) => useEffect(() => {
    if (value?.startsWith('#')) {
        setValue(value);
        return;
    };
    if (value) {
        const colorCode = colors?.[value];
        if (colorCode) {
            setValue(colorCode);
            return;
        }
    };
    setValue(value || "");
}, [colors, value, setValue]);





export const useGetEntityColor = (colors) => {
    const types = useTypesStore((s) => s.types);

    return useCallback((entity, defaultColor) => {
        if (entity?.data?.color) {
            const dataColor = entity?.data?.color;
            if (dataColor.startsWith('#')) {
                return dataColor;
            } else {
                return colors?.[dataColor] || colors?.blue || "#367aceff";
            }
        }


        if (types?.entity?.[entity?.type]?.subtypes?.[entity?.subtype]?.color) {
            const subtypeColor = types?.entity?.[entity?.type]?.subtypes?.[entity?.subtype]?.color;
            if (subtypeColor.startsWith('#')) {
                return subtypeColor;
            } else {
                return colors?.[subtypeColor] || colors?.blue || "#367aceff";
            }
        }


        if (types?.entity?.[entity?.type]?.color) {
            const typeColor = types?.entity?.[entity?.type]?.color;
            if (typeColor.startsWith('#')) {
                return typeColor;
            } else {
                return colors?.[typeColor] || colors?.blue || "#367aceff";
            }
        } else {
            return defaultColor || colors?.text_dark;
        }
    }, [colors, types]);
};



export const useGetRelationColor = (colors) => {
    const types = useTypesStore((s) => s.types);
    
    return useCallback((relation, defaultColor) => {
        if (relation?.data?.color) {
            const dataColor = relation?.data?.color;
            if (dataColor.startsWith('#')) {
                return dataColor;
            } else {
                return colors?.[dataColor] || colors?.blue || "#367aceff";
            }
        };



        if (types?.relation?.[relation?.type]?.color) {
            const typeColor = types?.relation?.[relation?.type]?.color;
            if (typeColor.startsWith('#')) {
                return typeColor;
            } else {
                return colors?.[typeColor] || colors?.blue || "#367aceff";
            }
        } else {
            return defaultColor || colors?.text_dark;
        }
    }, [colors, types]);
};