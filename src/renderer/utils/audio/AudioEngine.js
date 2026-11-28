// audioEngine.js
class AudioEngine {
  constructor() {
    this.audio = new Audio();
    this.audio.preload = "metadata";

    this._defaults = {
      src: null,
      title: null,

      isReady: false,
      isPlaying: false,
      isBuffering: false,
      isEnded: false,

      duration: 0,
      currentTime: 0,
      bufferedEnd: 0,

      volume: 1,
      muted: false,
      rate: 1,

      error: null,
    };

    this.state = { ...this._defaults };

    this._listeners = new Set();
    this._wire();
  }

  // ---- subscriptions ----
  subscribe(fn) {
    this._listeners.add(fn);
    fn(this.getState());
    return () => this._listeners.delete(fn);
  }

  _emit() {
    const snapshot = this.getState();
    for (const fn of this._listeners) fn(snapshot);
  }

  getState() {
    return { ...this.state };
  }

  // ---- internal ----
  _wire() {
    const a = this.audio;

    const updateTime = () => {
      this.state.currentTime = a.currentTime || 0;
      this._emit();
    };

    const updateDuration = () => {
      const d = Number.isFinite(a.duration) ? a.duration : 0;
      this.state.duration = d;
      this.state.isReady = d > 0 || a.readyState >= 1;
      this._emit();
    };

    const updateBuffered = () => {
      try {
        if (!a.buffered || a.buffered.length === 0) {
          this.state.bufferedEnd = 0;
        } else {
          this.state.bufferedEnd = a.buffered.end(a.buffered.length - 1);
        }
      } catch {
        this.state.bufferedEnd = 0;
      }
      this._emit();
    };

    a.addEventListener("timeupdate", updateTime);
    a.addEventListener("durationchange", updateDuration);
    a.addEventListener("loadedmetadata", updateDuration);
    a.addEventListener("progress", updateBuffered);

    a.addEventListener("play", () => {
      this.state.isPlaying = true;
      this.state.isEnded = false;
      this.state.error = null;
      this._emit();
    });

    a.addEventListener("pause", () => {
      this.state.isPlaying = false;
      this._emit();
    });

    a.addEventListener("ended", () => {
      this.state.isPlaying = false;
      this.state.isEnded = true;
      this._emit();
    });

    a.addEventListener("waiting", () => {
      this.state.isBuffering = true;
      this._emit();
    });

    a.addEventListener("playing", () => {
      this.state.isBuffering = false;
      this._emit();
    });

    a.addEventListener("canplay", () => {
      this.state.isBuffering = false;
      this.state.isReady = true;
      this._emit();
    });

    a.addEventListener("error", () => {
      const err = a.error ? { code: a.error.code, message: "Audio error" } : { message: "Audio error" };
      this.state.error = err;
      this.state.isPlaying = false;
      this.state.isBuffering = false;
      this._emit();
    });
  }

  // ---- public API ----
  load({ src, title } = {}) {
    if (!src) return;

    this.state.src = src;
    this.state.title = title ?? null;
    this.state.isReady = false;
    this.state.isEnded = false;
    this.state.error = null;
    this.state.duration = 0;
    this.state.currentTime = 0;
    this.state.bufferedEnd = 0;

    this.audio.src = src;
    this.audio.load();

    this._emit();
  }

  async play() {
    try {
      this.state.error = null;
      this._emit();
      await this.audio.play();
    } catch (e) {
      this.state.error = { message: e?.message || "Play failed" };
      this.state.isPlaying = false;
      this._emit();
    }
  }

  pause() {
    this.audio.pause();
  }

  stop() {
    this.audio.pause();
    try {
      this.audio.currentTime = 0;
    } catch {}
    this.state.currentTime = 0;
    this.state.isPlaying = false;
    this.state.isEnded = false;
    this._emit();
  }

  seek(seconds) {
    const d = this.state.duration || 0;
    const t = Math.max(0, Math.min(Number(seconds) || 0, d || Number.MAX_SAFE_INTEGER));
    try {
      this.audio.currentTime = t;
      this.state.currentTime = t;
      this._emit();
    } catch {}
  }

  setVolume(v) {
    const vol = Math.max(0, Math.min(1, Number(v)));
    this.audio.volume = Number.isFinite(vol) ? vol : 1;
    this.state.volume = this.audio.volume;
    this._emit();
  }

  setMuted(m) {
    this.audio.muted = !!m;
    this.state.muted = this.audio.muted;
    this._emit();
  }

  setRate(r) {
    const rate = Math.max(0.25, Math.min(4, Number(r)));
    this.audio.playbackRate = Number.isFinite(rate) ? rate : 1;
    this.state.rate = this.audio.playbackRate;
    this._emit();
  }

  // ✅ Clear everything back to defaults and unload the media
  clear() {
    const a = this.audio;

    // Stop immediately
    try { a.pause(); } catch {}
    // Best-effort reset time
    try { a.currentTime = 0; } catch {}

    // Detach/unload media (releases resource buffers in most browsers)
    try {
      a.removeAttribute("src");  // clears the src attribute
      a.load();                  // resets the element's resource selection
    } catch {}

    // Reset element-level props back to defaults
    a.preload = "metadata";
    a.volume = this._defaults.volume;
    a.muted = this._defaults.muted;
    a.playbackRate = this._defaults.rate;

    // Reset engine state
    this.state = { ...this._defaults };

    // Emit once
    this._emit();
  }
}

export const audioEngine = new AudioEngine();
