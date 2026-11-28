import { useEffect, useRef, useState, useCallback } from "react";

export default function useKeyHandler() {
  const keysRef = useRef(new Set());
  const [keys, setKeys] = useState(new Set());

  const sync = useCallback(() => {
    setKeys(new Set(keysRef.current));
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      const key = e.key;
      if (!keysRef.current.has(key)) {
        keysRef.current.add(key);
        sync();
      }
    };

    const onKeyUp = (e) => {
      const key = e.key;
      if (keysRef.current.has(key)) {
        keysRef.current.delete(key);
        sync();
      }
    };

    const onBlur = () => {
      if (keysRef.current.size > 0) {
        keysRef.current.clear();
        sync();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [sync]);

  return keys;
}
