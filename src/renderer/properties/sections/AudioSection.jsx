import { memo, useCallback, useMemo } from "react";
import { SectionWrapper } from "./SectionWrapper";
import { Column, Icon, Row } from "../../common/dom";
import { ID } from "../../utils/helpers";
import { Input } from "../../common/input";
import { useAudioPlayer } from "../../utils/audio/AudioPlayerContext";
import { useAudio } from "../../utils/hooks/useAudio";
import { useMenuStore } from "../../stores/useMenuStore";






const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
};

const toPercent = (value, min, max) => {
  if (max <= min) return "0%";
  return `${((value - min) / (max - min)) * 100}%`;
};




export const AudioSection = memo(function AudioSection({ section, colors, deleteSection, updateSection, onReorder}) {

    

    const addAudioItem = useCallback(() => {
        let newAudioItem = {
            id: `audio-${ID()}`,
            srcPath: '',
            title: '',
        };
        
        const newItems = [...(section?.items || []), newAudioItem];
        updateSection(section?.id, { items: newItems });
    }, [updateSection, section]);


    const updateItem = useCallback((itemId, data) => {
        const newItems = (section?.items || []).map(i => {
            if (i?.id === itemId) {
                return { ...i, ...data };
            };
            return i;
        });
        updateSection(section?.id, { items: newItems });
    }, [updateSection, section]);

    const deleteItem = useCallback((itemId) => {
        const newItems = (section?.items || []).filter(i => i?.id !== itemId);
        updateSection(section?.id, { items: newItems });
    }, [updateSection, section]);
    


    return <SectionWrapper section={section} colors={colors} deleteSection={deleteSection} updateSection={updateSection} onReorder={onReorder}
        options={<>
            <Icon value='add' onClick={addAudioItem} size='1.1em' />
        </>}>
        <Column style={{margin: 10, padding: 0, borderRadius: 5, overflow: 'hidden', gap: 2, fontSize: '0.9em'}}>
            {section?.items?.map((item, index) => <AudioItem 
                key={item?.id || index} 
                item={item} 
                colors={colors} 
                updateItem={updateItem} 
                deleteItem={deleteItem}
            />)}
        </Column>
    </SectionWrapper>
});














const AudioItem = memo(function AudioItem({ item, colors, updateItem, deleteItem }) {



    const  { state, load, play, pause, stop, seek, setVolume } = useAudioPlayer();
    const { src } = useAudio(item?.srcPath);


    const isActive = useMemo(() => {
        return state?.src && state?.src === src;
    }, [state?.src, src]);

    const onPlay = () => {
        if (!src) return;
        if (isActive) {
            play();
            return;
        };

        load({ src, title: item?.title || item?.srcPath });
        play();
    };


    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Delete Audio', icon: 'delete', action: () => {
                        deleteItem(item?.id);
                        closeMenu('custom-menu');
                    }, color: colors?.red }
                ]}
            ]
        });
    }, [item, deleteItem, colors]);



    const handleDrop = useCallback((e) => {
        let filePath = e.dataTransfer.getData('application/file-path');
        if (filePath) {
            updateItem(item?.id, { srcPath: filePath });
            return;
        };
    }, [updateItem, item?.id]);


    return <Row style={{ overflow: 'hidden', backgroundColor: colors?.bg2, alignItems: 'center' }} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
        <div style={{width: 5, height: '100%', background: colors?.bg3}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{alignItems: 'center'}}>
                <Icon value='audio' size='1.2em' style={{padding: 3}} />
                {src && <Input value={item?.title || ''} placeholder={item?.srcPath || 'Audio Title'} colors={colors} style={{border: 'none', background: 'inherit', flexGrow: 1}} />}
                {!src && <div style={{flexGrow: 1}}>Drag and drop an Audio File</div>}

                {!(state?.isPlaying && isActive) && <Icon value='play' size='1.2em' style={{padding: 3}} fillOnHover={true} onClick={onPlay} hvBg={colors?.bg3} />}
                {state?.isPlaying && isActive && <Icon value='pause' size='1.2em' style={{padding: 3}} fillOnHover={true} onClick={pause} hvBg={colors?.bg3} />}
                <Icon value='options' size='1.2em' style={{padding: 3}} fillOnHover={true} hvBg={colors?.bg3} onClick={openOptions} />
            </Row>

            {src && isActive && <Row style={{padding: '0px 5px', alignItems: 'center', gap: 10, flexGrow: 1}}>
                <div>{fmt(state?.currentTime)}</div>
                <input
                    className="gf-range"
                    type="range"
                    min={0}
                    max={state.duration || 0}
                    step={0.01}
                    value={Math.min(state.currentTime, state.duration || state.currentTime)}
                    onChange={(e) => seek(Number(e.target.value))}
                    style={{
                        flexGrow: 1,
                        "--val": toPercent(
                            state.currentTime,
                            0,
                            state.duration || 1
                        ),
                        "--fill": colors?.blue || "#0af",
                        "--track": colors?.bg,
                        "--thumb": colors?.text || "#fff"
                    }}
                />
                <div>{fmt(state?.duration)}</div>
            </Row>}
        </Column>
        
    </Row>
});