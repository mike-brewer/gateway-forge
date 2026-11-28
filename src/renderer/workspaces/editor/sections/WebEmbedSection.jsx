import { Column, Icon, Row } from "../../../common/dom";
import { Input } from "../../../common/input";




export const WebEmbedSection = ({ section, updateSection, colors }) => {

    return <Column style={{gap: 5, padding: 5, background: colors?.bg1, borderRadius: 5, resize: 'vertical'}}>
        {!section?.hideOptions && <Row style={{gap: 5}}>
            <Row style={{alignItems: 'center', gap: 5, flexGrow: 1}}>
                <Input type='text' value={section?.src || ''} onChange={newVal => updateSection(section.id, { src: newVal })}
                    style={{flexGrow: 1, textAlign: 'center'}} />

                <Input type='number' value={section?.height || 200} onBlur={newVal => updateSection(section.id, { height: newVal })}
                    style={{width: 80, textAlign: 'center'}} placeholder="Max Height" />
            </Row>

        </Row>}
        {section?.src && <iframe src={section?.src} style={{
            border: `1px solid ${colors?.bg3}`, 
            minHeight: section?.height || 200, 
            width: '100%',
            borderRadius: 5
        }} />}
        {!section?.src && <div style={{padding: '0px 5px', borderRadius: 5}}>
            Web Embed URL
        </div>}
    </Column>
};