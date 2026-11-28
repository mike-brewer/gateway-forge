
import { useMemo, useEffect } from 'react';
import { Column, Row } from '../common/dom'
import { useThemeStore } from '../stores/useThemeStore';
import { useConfigStore } from '../stores/useConfigStore';
import AppInformation from './project/AppInformation';
import ProjectsList from './project/ProjectsList';






function ProjectsLayout({config}) {
    const colors = useThemeStore((s) => s.getColors());

    const style = useMemo(() => ({
        background: colors?.bg,
        color: colors?.text_dark,
        overflow: 'hidden',
        width: '100%',
        height: '100%',
        fontFamily: 'Rajdhani'
    }), [colors]);

    const updateTitle = () => {
        window.api.window.updateTitle("Projects");
    };

    useEffect(() => {
        updateTitle();
    }, []);




    return <Row style={style}>
        <AppInformation config={config} colors={colors} />
        <ProjectsList config={config} colors={colors} />
    </Row>
};















export default ProjectsLayout