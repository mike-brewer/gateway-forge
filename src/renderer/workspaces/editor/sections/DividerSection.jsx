import { useMemo } from "react"





export const DividerSection = ({ section, colors }) => {

    const style = useMemo(() => ({
        width: '100%',
        border: `1px solid ${colors?.bg3}`,
        margin: '10px 0',
    }), [colors]);


    return <div style={style} />
}