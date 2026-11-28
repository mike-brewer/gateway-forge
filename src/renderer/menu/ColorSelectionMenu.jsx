import { useState } from "react";
import { MenuSection } from "./MenuComponents"
import { Icon, Row } from "../common/dom";




export const ColorSelectionMenu = ({ menu, onClose, colors }) => {


    const handleSelect = (type) => {
        menu?.onSelectColor?.(type);
        onClose();
    };

    const handleRemove = () => {
        menu?.onRemove?.();
        onClose();
    };

    return <>
        <MenuSection colors={colors} bg={colors?.bg2}>
            <div onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
            }}>
                <Icon value='delete' color={colors?.red} size='1.4em' hvBg={colors?.bg3} onClick={handleRemove} />
            </div>
        </MenuSection>
        <MenuSection colors={colors} >
            <ColorMenuOption color={colors?.bg} onSelect={() => handleSelect('bg')} colors={colors} />
            <ColorMenuOption color={colors?.bg1} onSelect={() => handleSelect('bg1')} colors={colors} />
            <ColorMenuOption color={colors?.bg2} onSelect={() => handleSelect('bg2')} colors={colors} />
            <ColorMenuOption color={colors?.bg3} onSelect={() => handleSelect('bg3')} colors={colors} />

            <ColorMenuOption color={colors?.text} onSelect={() => handleSelect('text')} colors={colors} />
            <ColorMenuOption color={colors?.text_dark} onSelect={() => handleSelect('text_dark')} colors={colors} />
            
            <ColorMenuOption color={colors?.border} onSelect={() => handleSelect('border')} colors={colors} />

            <ColorMenuOption color={colors?.red} onSelect={() => handleSelect('red')} colors={colors} />
            <ColorMenuOption color={colors?.orange} onSelect={() => handleSelect('orange')} colors={colors} />
            <ColorMenuOption color={colors?.yellow} onSelect={() => handleSelect('yellow')} colors={colors} />
            <ColorMenuOption color={colors?.green} onSelect={() => handleSelect('green')} colors={colors} />
            <ColorMenuOption color={colors?.blue} onSelect={() => handleSelect('blue')} colors={colors} />
            <ColorMenuOption color={colors?.indigo} onSelect={() => handleSelect('indigo')} colors={colors} />
            <ColorMenuOption color={colors?.violet} onSelect={() => handleSelect('violet')} colors={colors} />

            <ColorMenuOption color={colors?.pink} onSelect={() => handleSelect('pink')} colors={colors} />
            <ColorMenuOption color={colors?.teal} onSelect={() => handleSelect('teal')} colors={colors} />
            <ColorMenuOption color={colors?.brown} onSelect={() => handleSelect('brown')} colors={colors} />
            <ColorMenuOption color={colors?.white} onSelect={() => handleSelect('white')} colors={colors} />
            <ColorMenuOption color={colors?.black} onSelect={() => handleSelect('black')} colors={colors} />
        </MenuSection>
    </>
};



const ColorMenuOption = ({ color, onSelect, colors }) => {
    const [hover, setHover] = useState(false);


    return <Row onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
            onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelect?.();
            }}
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
            }}
            style={{padding: '2px 5px', alignItems: 'center', cursor: 'pointer', background: hover ? colors?.bg3 : 'transparent', transition: 'background 0.2s'}}
        >
        
        <div 
            style={{
                width: 30,
                height: 20,
                margin: '2px 5px',
                cursor: 'pointer',
                background: color,
                borderRadius: 5
            }} />
    </Row>
};