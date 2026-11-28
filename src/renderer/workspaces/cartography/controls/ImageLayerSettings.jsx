import { useCallback, useEffect, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom"
import { useImage } from "../../../utils/hooks/useImage";

const api = window.api;

const gcd = (a, b) => b === 0 ? a : gcd(b, a % b);
const aspectRatio = (w, h) => { const d = gcd(w, h); return `${w / d} : ${h / d}`; };

export const ImageLayerSettings = ({ layer, colors, entityId, updateLayer }) => {
    const [draggingOver, setDraggingOver] = useState(false);
    const [imgSize, setImgSize] = useState(null);

    const imgData = useImage(layer?.imagePath);

    // Reset dimensions whenever the image path changes
    useEffect(() => { setImgSize(null); }, [layer?.imagePath]);



    const handleDrop = useCallback((e) => {
        e.preventDefault();
        let relFiles = e.dataTransfer.getData('application/file-path');
        let fileKind = e.dataTransfer.getData('application/file-kind');
        if (!['image'].includes(fileKind)) return; // Only accept files for profile images

        if (relFiles) {
            updateLayer(layer.id, {
                imagePath: relFiles
            });
        };
    }, [layer, updateLayer]);


    const clearImageCache = useCallback(() => {
        if (layer?.imagePath) {
            api.tiles.invalidate(layer.imagePath);
            window.dispatchEvent(new CustomEvent("tiles:invalidate", { detail: { relFiles: layer.imagePath } }));
        }
    }, [layer]);

    return <Column style={{fontSize: '0.9em', overflow: 'hidden auto', gap: 5, scrollbarWidth: 'thin'}}>
        <Row style={{overflow: 'hidden', margin: 5, }} onDragEnter={() => setDraggingOver(true)} onDragLeave={() => setDraggingOver(false)} onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
            {imgData?.src
                ? <img
                    src={imgData.src}
                    style={{maxWidth: '100%', borderRadius: 4}}
                    title='Drag + Drop to change image'
                    onLoad={(e) => setImgSize({ width: e.target.naturalWidth, height: e.target.naturalHeight })}
                  />
                : <Row style={{pointerEvents: 'none', flexGrow: 1, margin: 10, borderRadius: 5, border: `2px dashed ${colors?.bg3}`, color: colors?.bg3, justifyContent: 'center', padding: 10, background: draggingOver ? colors?.bg2 : 'transparent'}}>
                    <div>Drag + Drop Image</div>
                </Row>
            }
        </Row>

        <Row style={{padding: '0px 10px'}}>
            <div>Image Size</div>
            <GSpacer />
            <div>{imgSize ? `${imgSize.width} x ${imgSize.height}` : '—'}</div>
        </Row>

        <Row style={{padding: '0px 10px'}}>
            <div>Aspect Ratio</div>
            <GSpacer />
            <div>{imgSize ? aspectRatio(imgSize.width, imgSize.height) : '—'}</div>
        </Row>
        
        <Row style={{padding: '0px 10px', justifyContent: 'end'}}>
            <Icon value='clear' label='Clear Cache' size='1em' hvBg={colors?.bg3} onClick={clearImageCache} style={{padding: 5, borderRadius: 4}} bg={colors?.bg2} />
        </Row>
    </Column>
};