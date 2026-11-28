import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, Icon, Row } from "../common/dom";
import { Input } from "../common/input";
import { MenuOption, MenuSection } from "./MenuComponents";



export const TimelineGroupMenu = ({ menu, onClose, colors }) => {
    const [inputValue, setInputValue] = useState('');
    const inputRef = useRef(null);

    useEffect(() => {
        requestAnimationFrame(() => inputRef.current?.focus());
    }, []);

    const allGroups     = menu?.allGroups     ?? [];
    const currentGroups = menu?.currentGroups ?? [];

    const filtered = useMemo(() =>
        allGroups.filter((g) =>
            !currentGroups.includes(g) &&
            g.toLowerCase().includes(inputValue.toLowerCase().trim())
        ),
        [allGroups, currentGroups, inputValue]
    );

    const assign = useCallback((name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        menu?.onAssign?.(trimmed);
        onClose();
    }, [menu, onClose]);

    const handleKeyDown = useCallback((e) => {
        if (e.key === 'Enter' && inputValue.trim()) assign(inputValue);
        if (e.key === 'Escape') onClose();
        e.stopPropagation();
    }, [inputValue, assign, onClose]);

    const showCreate = inputValue.trim() && !allGroups.includes(inputValue.trim());
    const showEmpty  = !inputValue.trim() && filtered.length === 0;

    return (
        <Column style={{ minWidth: 200 }}>

            {/* header */}
            <Row style={{ padding: '5px 8px', alignItems: 'center', gap: 6, background: colors?.bg2, borderBottom: `1px solid ${colors?.border}` }}>
                <Icon value='tag' size='1em' />
                <b style={{ fontSize: '0.85em' }}>Add Group</b>
            </Row>

            {/* search / create input */}
            <Input
                ref={inputRef}
                value={inputValue}
                onChange={setInputValue}
                onKeyDown={handleKeyDown}
                placeholder='Group name...'
                style={{ margin: 6, borderRadius: 4, fontSize: '0.85em' }}
            />

            {/* list */}
            <Column style={{ overflowY: 'auto', maxHeight: 200 }}>
                {showEmpty && (
                    <div style={{ fontSize: '0.8em', color: colors?.text_dark, padding: '4px 10px 8px' }}>
                        Type to create a new group
                    </div>
                )}

                {showCreate && (
                    <MenuSection colors={colors} bottomBorder={filtered.length > 0}>
                        <MenuOption
                            colors={colors}
                            icon='add'
                            label={`Create "${inputValue.trim()}"`}
                            action={() => assign(inputValue)}
                        />
                    </MenuSection>
                )}

                {filtered.length > 0 && (
                    <MenuSection colors={colors}>
                        {filtered.map((g) => (
                            <MenuOption
                                key={g}
                                colors={colors}
                                icon='tag'
                                label={g}
                                action={() => assign(g)}
                            />
                        ))}
                    </MenuSection>
                )}
            </Column>
        </Column>
    );
};
