import { useMemo } from "react";
import { Column, Row } from "../common/dom";

/**
 * A lightweight placeholder shown while a workspace's JS chunk is loading
 * (React.lazy Suspense fallback) or while heavy data is being computed
 * after the first paint.
 */
export const WorkspaceSkeleton = ({ colors }) => {
    const toolbarStyle = useMemo(() => ({
        flexShrink: 0,
        height: 36,
        background: colors?.bg2 ?? '#1e1e1e',
        borderBottom: `2px solid ${colors?.bg ?? '#141414'}`,
        opacity: 0.7,
    }), [colors?.bg, colors?.bg2]);

    const bodyStyle = useMemo(() => ({
        flexGrow: 1,
        background: colors?.bg1 ?? '#181818',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    }), [colors?.bg1]);

    const spinnerStyle = {
        width: 28,
        height: 28,
        borderRadius: '50%',
        border: `3px solid ${colors?.bg3 ?? '#333'}`,
        borderTopColor: colors?.blue ?? '#4f8ff7',
        animation: 'gwf-spin 0.7s linear infinite',
    };

    return (
        <>
            <style>{`@keyframes gwf-spin{to{transform:rotate(360deg)}}`}</style>
            <Column style={{ width: '100%', height: '100%', overflow: 'hidden' }}>
                <Row style={toolbarStyle} />
                <div style={bodyStyle}>
                    <div style={spinnerStyle} />
                </div>
            </Column>
        </>
    );
};
