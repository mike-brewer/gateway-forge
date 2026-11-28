import { useEffect, useRef, useState } from "react"
import { Icon } from "../common/dom"



export const SpinLoader = ({ size, color, style }) => {
    const [value, setValue] = useState(10);
    const valueRef = useRef(value);

    useEffect(() => {
        const interval = setInterval(() => {
            switch (valueRef.current) {
                case 10: {
                    setValue(20);
                    valueRef.current = 20;
                    break;
                };
                case 20: {
                    setValue(40);
                    valueRef.current = 40;
                    break;
                }
                case 40: {
                    setValue(60);
                    valueRef.current = 60;
                    break;
                };
                case 60: {
                    setValue(80);
                    valueRef.current = 80;
                    break;
                };
                case 80: {
                    setValue(90);
                    valueRef.current = 90;
                    break;
                };
                case 90: {
                    setValue(10);
                    valueRef.current = 10;
                    break;
                };
                default: {
                    setValue(10);
                    valueRef.current = 10;
                }
            }
        }, 100);

        return () => clearInterval(interval);
    }, []);

    return <Icon value={`loader_${value}`} size={size || '1.5em'} color={color} />
}