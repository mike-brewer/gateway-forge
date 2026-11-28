import React, { useEffect, useMemo, useRef } from "react";
import { Row } from "../common/dom";
import Sidebar from "../sidebars/Sidebar";
import { useThemeStore } from "../stores/useThemeStore";
import { useStateStore } from "../stores/useStateStore";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { useProjectController } from "../utils/hooks/useProjectController";
import Properties from "../properties/Properties";
import Workspaces from "../workspaces/Workspaces";
import MenuLayer from "../menu/MenuLayer";
import { useClearCircularContains } from "../utils/hooks/useClearCircularContains";
import { AudioPlayerProvider } from "../utils/audio/AudioPlayerContext";
import { StaggerRow, StaggerRowItem } from "../common/animate";









function MainLayout({ projectPath, colors }) {
  const fontFamily = useStateStore((s) => s.state?.ui?.fontFamily);
  const stateLoaded = useStateStore((s) => s.isLoaded);
  const entitiesLoaded = useEntitiesStore((s) => s.isLoaded);

  const style = useMemo(() => ({
    background: colors?.bg,
    color: colors?.text_dark,
    overflow: "hidden",
    width: "100%",
    height: "100%",
    fontFamily: fontFamily || "Rajdhani",
  }), [colors, fontFamily]);

  useProjectController(projectPath);

  useClearCircularContains({ enabled: true });

  // Don't render workspace/sidebar/properties until the state store (and entities)
  // have finished loading. This prevents child components from calling
  // updateUI/updateLayout/updateState before `state` is initialized.
  const ready = stateLoaded && entitiesLoaded;

  return <AudioPlayerProvider>
    <StaggerRow style={style}>
      {ready && <>
        <Sidebar colors={colors} />

        <StaggerRowItem initial={{opacity: 0}} animate={{ opacity: 1 }} delay={0.5} style={{display: 'flex', flexGrow: 1, position: 'relative', overflow: 'hidden'}}>
          <Workspaces colors={colors} />
        </StaggerRowItem>
        
        <StaggerRowItem delay={0.5} style={{display: 'flex', position: 'relative', overflow: 'hidden', flexShrink: 0}}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <Properties colors={colors} />
        </StaggerRowItem>
      </>}
    </StaggerRow>

    
  </AudioPlayerProvider>
  
}

export default MainLayout;
