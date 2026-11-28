

import { useEffect, useMemo } from "react";
import { useThemeStore } from "../../stores/useThemeStore";


export const useInitializeThemes = () => {
  const isLoaded = useThemeStore((s) => s.isLoaded);
  const isLoading = useThemeStore((s) => s.isLoading);
  const error = useThemeStore((s) => s.error);
  const load = useThemeStore((s) => s.load);

  useEffect(() => {
    load();
  }, [load]);

  const ready = useMemo(() => isLoaded && !isLoading && !error, [isLoaded, isLoading, error]);

  return { ready, isLoading, error };
};
