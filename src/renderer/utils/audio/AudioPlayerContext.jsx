



// AudioPlayerContext.js
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { audioEngine } from "./AudioEngine.js";
import { useConfigStore } from "../../stores/useConfigStore.js";




const AudioPlayerContext = createContext(null);

export function AudioPlayerProvider({ children }) {
        
    const [state, setState] = useState(audioEngine.getState());
    const lastOpenedProjectPath = useConfigStore((s) => s.config.lastOpenedProjectPath);


    useEffect(() => {
        return audioEngine.subscribe(setState);
    }, []);

    const api = useMemo(() => {
        return {
            // state
            state,

            // commands
            load: (payload) => audioEngine.load(payload),
            play: () => audioEngine.play(),
            pause: () => audioEngine.pause(),
            stop: () => audioEngine.stop(),
            seek: (t) => audioEngine.seek(t),
            setVolume: (v) => audioEngine.setVolume(v),
            setMuted: (m) => audioEngine.setMuted(m),
            setRate: (r) => audioEngine.setRate(r),
            clear: () => audioEngine.clear(),
        };
    }, [state]);


    useEffect(() => {
        audioEngine.clear();
    }, [lastOpenedProjectPath]);

    return <AudioPlayerContext.Provider value={api}>{children}</AudioPlayerContext.Provider>;
};







export function useAudioPlayer() {
    const ctx = useContext(AudioPlayerContext);
    if (!ctx) throw new Error("useAudioPlayer must be used within AudioPlayerProvider");
    return ctx;
}
