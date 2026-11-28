import { Row } from "../../../common/dom";



export const CONTAINED_BY_TOOLTIP = 'New items created on this layer are automatically linked with a contains relation to the selected entity. This only affects future items on this layer and does not change the entity currently opened in the workspace.';


export const ContainedByLabel = ({ colors }) => (
    <Row style={{ gap: 4, alignItems: 'center' }}>
        <div>Contained By</div>
        <span
            title={CONTAINED_BY_TOOLTIP}
            style={{
                fontSize: '0.95em',
                color: colors?.text2 || colors?.bg4 || '#888',
                cursor: 'help',
                lineHeight: 1,
            }}>
            ⓘ
        </span>
    </Row>
);


export const ContainedByHint = ({ colors }) => (
    <div
        title={CONTAINED_BY_TOOLTIP}
        style={{
            padding: '0 10px 5px',
            fontSize: '0.78em',
            lineHeight: 1.35,
            color: colors?.text2 || colors?.bg4 || '#888',
        }}>
        New items added on this layer are auto-contained by the selected entity. This does not affect the entity currently opened in the workspace.
    </div>
);


export const SectionLabel = ({ label, colors }) => (
    <Row style={{ marginTop: 10, padding: '6px 10px 2px', fontSize: '0.75em', letterSpacing: '0.08em', textTransform: 'uppercase', color: colors?.bg4 || '#888' }}>
        {label}
    </Row>
);