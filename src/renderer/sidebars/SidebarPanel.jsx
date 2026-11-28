import { useRef, useMemo } from "react";
import { Column, Icon, Row } from "../common/dom";
import { useStateStore, useUIState } from "../stores/useStateStore";
import { capitalize } from "../utils/helpers";
import SettingsSidebar from "./settings/SettingsSidebar";
import BookmarksSidebar from "./bookmarks/BookmarksSidebar";
import PluginsSidebar from "./plugins/PluginsSidebar";
import FilesSidebar from "./files/FilesSidebar";
import EntitiesSidebar from "./entities/EntitiesSidebar";
import RelationsSidebar from "./relations/RelationsSidebar";
import DocumentsSidebar from "./documents/DocumentsSidebar";
import ToolsSidebar from "./tools/ToolsSidebar";
import SequenceSidebar from "./sequence/SequenceSidebar";
import DisplaySidebar from "./display/DisplaySidebar";
import ModulesSidebar from "./modules/ModulesSidebar";






export const SidebarPanel = ({ colors }) => {
    const columnRef = useRef(null);
    const ui = useUIState();
    const updateUI = useStateStore((s) => s.updateUI);

    const sidebar = useStateStore((s) => s.state?.sidebar);

    const style = useMemo(() => ({
        background: colors?.bg1,
        width: 300,
        minWidth: 300,
        flexShrink: 0,
        overflow: 'hidden',
        transition: 'width 0.3s ease'
    }), [colors]);



    return sidebar && <Column ref={columnRef} style={style}>
        <Row style={{padding: '5px', alignItems: 'center', background: colors?.bg1, justifyContent: 'space-between'}}>
            <div style={{fontSize: '1.2em', fontWeight: 'bold', padding: '5px 10px', color: colors?.text}}>{capitalize(sidebar)}</div>
            <Row style={{ alignItems: 'center', gap: 4 }}>
                <Icon value='left' style={{padding: 5}} color={colors?.red} onClick={() => useStateStore.getState().update({ sidebar: null })} size='1.3em' />
            </Row>
        </Row>


        {sidebar === 'bookmarks' && <BookmarksSidebar colors={colors}/>}
        {sidebar === 'entities' && <EntitiesSidebar colors={colors} />}
        {sidebar === 'documents' && <DocumentsSidebar colors={colors} />}
        {sidebar === 'relations' && <RelationsSidebar colors={colors} />}
        {sidebar === 'files' && <FilesSidebar colors={colors} />}

        {sidebar === 'sequence' && <SequenceSidebar colors={colors} />}
        {sidebar === 'tools' && <ToolsSidebar colors={colors} />}


        {sidebar === 'module' && <ModulesSidebar colors={colors} />}

        {sidebar === 'display' && <DisplaySidebar colors={colors} />}
        {sidebar === 'settings' && <SettingsSidebar colors={colors} />}
        {sidebar === 'plugins' && <PluginsSidebar colors={colors} />}
    </Column>
};
