import { useState } from "react"
import { Icon, Row } from "../common/dom"
import { Input } from "../common/input";




export const CustomIconMenu = ({ menu, colors, onClose }) => {
    const [value, setValue] = useState(menu?.value || '');


    return <Row style={{ alignItems: 'center', gap: 5, padding: 5, background: colors?.bg1 }}>
        <Icon icon={value} fillOnHover={true} size='1.2em' />
        <Input value={value} onChange={(newValue) => setValue(newValue?.toLowerCase().replaceAll(' ', '_'))} placeholder="Enter Icon Key" />

        <Icon value='save' size='1.2em' color={value && colors?.green} fillOnHover={true} onClick={() => menu?.onSave?.(value)} />
        <Icon value='close' size='1.2em' color={colors?.red} fillOnHover={true} onClick={onClose} />
    </Row>
}