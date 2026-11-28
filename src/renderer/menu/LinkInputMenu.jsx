import { useCallback, useEffect, useRef, useState } from "react";
import { Column, Icon, Row } from "../common/dom";
import { Input } from "../common/input";


export const LinkInputMenu = ({ menu, onClose, colors }) => {
    const [url, setUrl] = useState("https://");
    const inputRef = useRef(null);

    useEffect(() => {
        // Auto-focus the input on mount
        requestAnimationFrame(() => inputRef.current?.focus());
    }, []);

    const handleSubmit = useCallback(() => {
        const trimmed = url.trim();
        if (trimmed && trimmed !== "https://") {
            menu?.onSubmit?.(trimmed);
        }
        onClose();
    }, [url, menu, onClose]);

    const handleKeyDown = useCallback((e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            handleSubmit();
        }
        if (e.key === "Escape") {
            e.preventDefault();
            onClose();
        }
        e.stopPropagation();
    }, [handleSubmit, onClose]);

    return (
        <Column style={{ minWidth: 300,}}>
            <Row style={{ padding: '5px', alignItems: "center", gap: 6, background: colors?.bg2 }}>
                <Icon value="add_link" size="1.1em" />
                <b style={{ fontSize: "0.9em", whiteSpace: "nowrap" }}>Insert Link</b>
            </Row>
            <Input
                
                type="text"
                value={url}
                onChange={(newUrl) => setUrl(newUrl)}
                onKeyDown={handleKeyDown}
                placeholder="https://example.com"
                style={{
                    width: "100%",
                    padding: "5px 8px",
                    borderRadius: 4,
                    color: colors?.text || '#eee',
                    border: 'none',
                    outline: "none",
                    fontSize: "0.9em",
                    boxSizing: "border-box",
                }}
            />
            <Row style={{ gap: 2 }}>
                <Icon
                    value="close"
                    size="1em"
                    label="Cancel"
                    bg={colors?.bg1}
                    hvBg={colors?.bg2}
                    style={{ padding: 5, flexGrow: 1 }}
                    onClick={onClose}
                />
                <Icon
                    value="check"
                    size="1em"
                    label="Insert"
                    bg={colors?.bg1}
                    hvBg={colors?.bg2}
                    style={{ padding: 5, flexGrow: 1 }}
                    color={colors?.green}
                    onClick={handleSubmit}
                />
            </Row>
        </Column>
    );
};
