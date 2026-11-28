import { Column, Icon, Row } from "../../../common/dom";
import { Input } from "../../../common/input";
import { useImage } from "../../../utils/hooks/useImage";




export const ImageSection = ({ section, updateSection, colors }) => {
    const imgData = useImage(section?.srcPath);

    return <Column style={{gap: 5, padding: 5, background: colors?.bg1, borderRadius: 5}}>
        {!section?.hideOptions && <Row style={{gap: 5}}>
            <Row style={{alignItems: 'center', gap: 5, padding: 5, borderRadius: 5, background: colors?.bg2}}>
                <div style={{color: colors?.text, margin: '0px 5px'}}>Height</div>
                <Input type='number' value={section?.maxHeight || ''} onChange={newHeight => updateSection(section.id, { maxHeight: Number(newHeight) })}
                    style={{width: 60, textAlign: 'center'}} />
            </Row>

            <Icon value='add_file' size='1.2em' style={{padding: 5, borderRadius: 5}} bg={colors?.bg2} hvBg={colors?.bg3} />
        </Row>}
        {imgData?.src && <img src={imgData?.src} style={{
            border: `1px solid ${colors?.bg3}`, 
            maxHeight: section?.maxHeight, 
            objectFit: 'cover',
            overflow: 'hidden',
            borderRadius: 5
        }} />}
        {!imgData?.src && <div style={{padding: '0px 5px', borderRadius: 5}}>
            Drag and drop an Image File
        </div>}
    </Column>
};