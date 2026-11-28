import { useState, useEffect } from "react";

export function useOnlineStatus() {
    const [isOnline, setIsOnline] = useState(() => navigator.onLine);


    const updateNetworkStatus = () => {
        setIsOnline(navigator.onLine);
    };


    useEffect(() => {
        updateNetworkStatus(); // Initial check on mount
    }, []);


    
    useEffect(() => {
        window.addEventListener("load", updateNetworkStatus);
        window.addEventListener("online", updateNetworkStatus);
        window.addEventListener("offline", updateNetworkStatus);

        return () => {
            window.removeEventListener("load", updateNetworkStatus);
            window.removeEventListener("online", updateNetworkStatus);
            window.removeEventListener("offline", updateNetworkStatus);
        };
    }, []);

    return isOnline;
};
