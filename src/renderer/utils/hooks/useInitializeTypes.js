import { useEffect } from "react";
import { useTypesStore } from "../../stores/useTypesStore"


export const useInitializeTypes = (projectPath) => {
    const loadTypes = useTypesStore((s) => s.loadTypes);
    const subscribeRemote = useTypesStore((s) => s.subscribeRemote);
    const unsubscribeRemote = useTypesStore((s) => s.unsubscribeRemote);
    const types = useTypesStore((s) => s.types);

    useEffect(() => {
        loadTypes(projectPath);
        subscribeRemote();

        return () => {
            unsubscribeRemote();
        };
    }, [projectPath]);
};