import { useMemo } from "react";
import { Column, GSpacer, HSpacer, Icon } from "../common/dom";
import { useStateStore } from "../stores/useStateStore";
import { StaggerColumn, StaggerColumnItem } from "../common/animate";









export const SidebarNavigation = ({ colors }) => {
    const update = useStateStore((s) => s.update);
    const sidebar = useStateStore((s) => s.state?.sidebar);

    const style = useMemo(() => ({
        background: colors?.bg2,
        borderRight: `2px solid ${colors?.bg}`,
    }), [colors]);


    const divider = useMemo(() => <div style={{borderTop: `2px solid ${colors?.bg}`, width: '100%', margin: '5px 0px'}} />, [colors?.bg]);



    /**
     * server states
     *      - idle (current icon)
     *      - checking, connecting (loading wifi bars)
     *      - connected (wifi bars)
     *      - error
     *      - offline
     */
    
    return <Column style={style}>
        <HSpacer size={5} />
        
        <StaggerColumn style={{width: '100%'}} >
            <StaggerColumnItem delay={0.1} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='display' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'display' ? colors?.orange : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.orange} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'display' })} selected={sidebar === 'display'} size='1.3em' />
            </StaggerColumnItem>
            
            <StaggerColumnItem delay={0.2} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                {divider}
            </StaggerColumnItem>

            <StaggerColumnItem delay={0.3} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='bookmark' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'bookmarks' ? colors?.yellow : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.yellow} hvBg={colors?.bg3} 
                    onClick={() => update({ sidebar: 'bookmarks' })} selected={sidebar === 'bookmarks'} size='1.3em' />
            </StaggerColumnItem>

            <StaggerColumnItem delay={0.4} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='entities' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'entities' ? colors?.blue : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.blue} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'entities' })} selected={sidebar === 'entities'} size='1.3em' />
            </StaggerColumnItem>
            <StaggerColumnItem delay={0.5} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='document' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'documents' ? colors?.orange : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.orange} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'documents' })} selected={sidebar === 'documents'} size='1.3em' />
            </StaggerColumnItem>
            <StaggerColumnItem delay={0.6} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='relations' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'relations' ? colors?.violet : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.violet} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'relations' })} selected={sidebar === 'relations'} size='1.3em' />
            </StaggerColumnItem>
            <StaggerColumnItem delay={0.7} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='files' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'files' ? colors?.red : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.red} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'files' })} selected={sidebar === 'files'} size='1.3em' />
            </StaggerColumnItem>
    
            
        </StaggerColumn>



        <GSpacer />

        <StaggerColumn style={{width: '100%'}} >

            

            <StaggerColumnItem delay={0.7} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='tool' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'tools' ? colors?.red : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.red} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'tools' })} selected={sidebar === 'tools'} size='1.3em' />
            </StaggerColumnItem>

            <StaggerColumnItem delay={0.6} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='sequence' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'sequence' ? colors?.violet : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.violet} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'sequence' })} selected={sidebar === 'sequence'} size='1.3em' />
            </StaggerColumnItem>

            
            <StaggerColumnItem delay={0.5} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                {divider}
            </StaggerColumnItem>
            
            <StaggerColumnItem delay={0.4} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='module' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'module' ? colors?.violet : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.violet} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'module' })} selected={sidebar === 'module'} size='1.3em' />
            </StaggerColumnItem>

             <StaggerColumnItem delay={0.3} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='plugins' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'plugins' ? colors?.teal : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.teal} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'plugins' })} selected={sidebar === 'plugins'} size='1.3em' title='Plugins' />
            </StaggerColumnItem>

            <StaggerColumnItem delay={0.2} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                {divider}
            </StaggerColumnItem>

            <StaggerColumnItem delay={0.1} initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }}>
                <Icon value='settings' fillOnHover={true} style={{padding: '5px', borderLeft: `2px solid ${sidebar === 'settings' ? colors?.text : 'transparent'}`, borderRight: `2px solid transparent`}} hvColor={colors?.text} hvBg={colors?.bg3}
                    onClick={() => update({ sidebar: 'settings' })} selected={sidebar === 'settings'} size='1.3em' />
            </StaggerColumnItem>
        </StaggerColumn>

        <HSpacer size={5} />
    </Column>
};