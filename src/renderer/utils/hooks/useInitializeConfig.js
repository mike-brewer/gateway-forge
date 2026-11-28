

import { useEffect, useMemo } from "react";
import { useConfigStore } from "../../stores/useConfigStore";

export const useInitializeConfig = () => {
  const isLoaded = useConfigStore((s) => s.isLoaded);
  const isLoading = useConfigStore((s) => s.isLoading);
  const error = useConfigStore((s) => s.error);
  const load = useConfigStore((s) => s.load);
  const config = useConfigStore((s) => s.config);

  useEffect(() => {
    load();
  }, [load]);

  const ready = useMemo(() => isLoaded && !isLoading && !error, [isLoaded, isLoading, error]);

  return { ready, isLoading, error, config };
};
