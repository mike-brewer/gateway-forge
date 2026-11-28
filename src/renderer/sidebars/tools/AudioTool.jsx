

// GlobalAudioBar.js
import React, { useCallback } from "react";
import { useAudioPlayer } from "../../utils/audio/AudioPlayerContext";
import { Column, GSpacer, Icon, Row } from "../../common/dom";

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




export function AudioTool({ colors }) {
    const { state, play, pause, stop, seek, setVolume } = useAudioPlayer();





    return <Column style={{ paddingBottom: 5 }}>
        {state.src && <Row style={{alignItems: 'center', padding: '0px 5px', background: colors?.bg2}}>
            <GSpacer />
            {!state?.isPlaying && <Icon value='play' fillOnHover={true} onClick={play} title='Play Audio' size='1.3em' />}
            {state?.isPlaying && <Icon value='pause' fillOnHover={true} onClick={pause} title='Pause Audio' size='1.3em' />}
            <Icon value='stop' fillOnHover={true} onClick={stop} title='Stop Audio' size='1.3em' />
        </Row>}
        <Row style={{padding: '5px 10px'}}>
            <div style={{textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap'}}>{state?.title || 'No Audio Selected'}</div>
            <GSpacer />
            <Row style={{whiteSpace: 'nowrap', marginLeft: 10}}>
                {fmt(state?.currentTime)} / {fmt(state?.duration)}
            </Row>
        </Row>
        {state?.src && <Row style={{padding: '5px 10px', alignItems: 'center', gap: 10}}>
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


            <input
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
                    "--val": `${state.volume * 100}%`,
                    "--fill": state.muted ? "#666" : colors?.violet || "#a0f",
                    "--track": colors?.bg,
                    "--thumb": colors?.text || "#fff"
                }}
            />

        </Row>}
  </Column>
    
  
}
