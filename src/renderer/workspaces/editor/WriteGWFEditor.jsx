import { useMemo } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { EditorSections } from "./EditorSections";
import { useStateStore } from "../../stores/useStateStore";



const sectionContainerStyle = {flexGrow: 1, gap: 10, overflow: 'hidden auto', scrollbarWidth: 'thin', paddingTop: 50};



export const WriteGWFEditor = ({ doc, colors, updateSection, insertSection, deleteSection, splitSection, layoutIndex, entityId, editorRef, moveSection, activeSectionId, selectedSectionIds, onSectionClick, onEditorContainerClick}) => {
    const appFont = useStateStore((s) => s.state?.ui?.fontFamily || 'Rajdhani');


    const formatStyles = useMemo(() => {
        let format = doc?.format || {};
        return {
            gap: 10,
            fontFamily: format?.fontFamily || appFont,
            fontSize: format?.fontSize ? `${format.fontSize}px` : '14px',
        };
    }, [doc?.format, colors, appFont]);

    return doc && <Column ref={editorRef} style={sectionContainerStyle} onClick={onEditorContainerClick}>
        <Column style={formatStyles}>
            <EditorSections 
                doc={doc} 
                colors={colors} 
                updateSection={updateSection}
                insertSection={insertSection}
                deleteSection={deleteSection}
                splitSection={splitSection}
                layoutIndex={layoutIndex} 
                entityId={entityId}
                editorRef={editorRef}
                moveSection={moveSection}
                activeSectionId={activeSectionId}
                selectedSectionIds={selectedSectionIds}
                onSectionClick={onSectionClick}
            />
        </Column>
        <SectionCreationBar colors={colors} doc={doc} insertSection={insertSection} />
        <div style={{height: 300, flexShrink: 0}} />
    </Column>
};



const creationBarContainerStyle = { marginBottom: 20, marginTop: 20 };

const SectionCreationBar = ({ colors, doc, insertSection }) => {

    const props = useMemo(() => ({ style: { padding: 5 }, hvBg: colors?.bg3, fillOnHover: true }), [colors]);
    const creationBarStyle = useMemo(() => ({margin: '0px auto', borderRadius: 5,  overflow: 'hidden', background: colors?.bg2, flexShrink: 0}), [colors?.bg2]);

    return <Column style={creationBarContainerStyle}>
        <Row style={{margin: 'auto', color: colors?.text_dark, fontSize: '0.9em'}}>
            <i>Create New Section</i>
        </Row>
        <Row style={creationBarStyle}>
            <Icon value='header' size='1.2em' {...props} onClick={() => insertSection('header', null, { content: '', level: 1 })} />
            <Icon value='paragraph' size='1.2em' {...props} onClick={() => insertSection('paragraph', null, { content: '' })} />
            <Icon value='list' size='1.2em' {...props} onClick={() => insertSection('list', null, { items: [] })} />
            <Icon value='table' size='1.2em' {...props} onClick={() => insertSection('table', null, { rows: [], columns: [] })} />
            <div style={{borderLeft: `2px solid ${colors?.bg}`, height: '100%', margin: '0px 5px',}} />
            <Icon value='image'  size='1.2em' {...props} onClick={() => insertSection('image', null, { src: '' })} />
            <Icon value='video'  size='1.2em' {...props} onClick={() => insertSection('video', null, { src: '' })} />
            <Icon value='audio'  size='1.2em' {...props} onClick={() => insertSection('audio', null, { src: '' })} />
            <Icon value='web_embed'  size='1.2em' {...props} onClick={() => insertSection('web_embed', null, { src: '' })} />

            
            <div style={{borderLeft: `2px solid ${colors?.bg}`, height: '100%', margin: '0px 5px',}} />
            <Icon value='divider' size='1.2em' {...props} onClick={() => insertSection('divider', null, {})} />    
        </Row>
        
    </Column>

};
