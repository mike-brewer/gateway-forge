import { useInitializeConfig } from "./utils/hooks/useInitializeConfig";
import { useInitializeThemes } from "./utils/hooks/useInitializeThemes";
import ProjectsLayout from "./layout/ProjectsLayout";
import MainLayout from "./layout/MainLayout";
import { useInitializeTypes } from "./utils/hooks/useInitializeTypes";
import MenuLayer from "./menu/MenuLayer";
import { useThemeStore } from "./stores/useThemeStore";
import NotificationLayer from "./notification/NotificationLayer";
import ErrorBoundary from "./common/ErrorBoundary";
import LegalViewer from "./legal/LegalViewer";
import SequenceLayer from "./sequence/SequenceLayer";

export default function App() {
    const { config } = useInitializeConfig();
    const colors = useThemeStore((s) => s?.draftActiveTheme?.colors || s.activeTheme?.colors); // prefer direct select
    
    useInitializeThemes();
    useInitializeTypes(config?.lastOpenedProjectPath);

    return <ErrorBoundary>
        {config?.lastOpenedProjectPath
            ? <MainLayout projectPath={config?.lastOpenedProjectPath} colors={colors} />
            : <ProjectsLayout config={config} colors={colors} />
        }
        <MenuLayer colors={colors} />
        <NotificationLayer colors={colors} />
        <LegalViewer colors={colors} />
        <SequenceLayer colors={colors} />
    </ErrorBoundary>
}
