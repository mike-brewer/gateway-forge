import { useMemo } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom";
import { useAudioPlayer } from "../../../utils/audio/AudioPlayerContext";
import { useAudio } from "../../../utils/hooks/useAudio";
import { Input } from "../../../common/input";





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





export const AudioSection = ({ section, updateSection, colors }) => {


    const  { state, load, play, pause, stop, seek, setVolume } = useAudioPlayer();
    const { src } = useAudio(section?.srcPath);


    const isActive = useMemo(() => {
        return state?.src && state?.src === src;
    }, [state?.src, src]);

    const onPlay = () => {
        if (!src) return;
        if (isActive) {
            play();
            return;
        };

        load({ src, title: section?.title || section?.srcPath });
        play();
    };





    return <Column style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden'}}>
        <Row style={{alignItems: 'center'}}>
            <Icon value='audio' size='1.2em' style={{padding: 5}} />
            

            {!src && <div style={{marginLeft: 10}}>
                Drag and drop an Audio File
            </div>}

            {src && <Input value={section?.title || ''} placeholder={section?.srcPath || 'Unknown Audio'} 
                style={{border: 'none', background: 'inherit'}} onBlur={(newTitle) => updateSection(section?.id, { title: newTitle })} />}


            <GSpacer />
            {src && <input
                className="gf-range"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={state.volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                style={{
                    width: 80,
                    borderRadius: 5,
                    marginRight: 15,
                    "--val": `${state.volume * 100}%`,
                    "--fill": state.muted ? "#666" : colors?.violet || "#a0f",
                    "--track": colors?.bg,
                    "--thumb": colors?.text || "#fff"
                }}
            />}
            
            {!(state?.isPlaying && isActive) && 
                <Icon value='play' size='1.4em' onClick={onPlay} style={{padding: 5, marginLeft: 'auto'}} hvBg={colors?.bg3} fillOnHover={true} />}
            {state?.isPlaying && isActive && 
                <Icon value='pause' size='1.4em' onClick={pause} style={{padding: 5}} hvBg={colors?.bg3} fillOnHover={true} />}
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
};