// Sound for Coral Run: every sound is synthesised with WebAudio, no files.
// The engine hums, rings chime, landings thud. All guarded: a browser with
// no audio just plays silent.
export function createSound() {
  const sound = {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    warnOsc: null,
    warnGain: null,
    muted: false,
    started: false,
    volume: 0.7,
    engineOn: true,
    sfxOn: true,

    /** Apply the player's audio settings (volume 0..1, engine, SFX, mute). */
    applySettings(settings) {
      this.volume = Math.min(1, Math.max(0, (settings.volume || 0) / 100));
      this.engineOn = settings.engineSound !== false;
      this.sfxOn = settings.sfx !== false;
      this.setMuted(settings.muted === true);
    },

    /** Master level from the volume slider (0.5 is the old full volume). */
    masterLevel() {
      return this.muted ? 0 : this.volume * 0.5;
    },

    /** Create the audio graph on the first user gesture. */
    ensure() {
      if (this.started) return;
      this.started = true;
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.masterLevel();
        this.master.connect(this.ctx.destination);
        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.value = 0;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        this.engineOsc = this.ctx.createOscillator();
        this.engineOsc.type = 'sawtooth';
        this.engineOsc.frequency.value = 58;
        this.engineOsc2 = this.ctx.createOscillator();
        this.engineOsc2.type = 'square';
        this.engineOsc2.frequency.value = 116;
        const g2 = this.ctx.createGain();
        g2.gain.value = 0.4;
        this.engineOsc.connect(filter);
        this.engineOsc2.connect(g2);
        g2.connect(filter);
        filter.connect(this.engineGain);
        this.engineGain.connect(this.master);
        this.engineOsc.start();
        this.engineOsc2.start();
        // Stall horn: a steady reed tone, silent until the wing quits.
        this.warnGain = this.ctx.createGain();
        this.warnGain.gain.value = 0;
        this.warnOsc = this.ctx.createOscillator();
        this.warnOsc.type = 'square';
        this.warnOsc.frequency.value = 950;
        this.warnOsc.connect(this.warnGain);
        this.warnGain.connect(this.master);
        this.warnOsc.start();
        // Browsers often create the context suspended; resume it now that
        // a gesture has happened, otherwise the game stays silent.
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch (err) {
        this.ctx = null;
      }
    },

    /** Engine note follows RPM and throttle; silent with the engine off. */
    setEngine(rpm, throttle, airborne) {
      if (!this.ctx || !this.engineOsc) return;
      const t = this.ctx.currentTime;
      const level = !this.engineOn ? 0 : airborne ? 0.04 + throttle * 0.09 : throttle * 0.03;
      this.engineGain.gain.setTargetAtTime(level, t, 0.1);
      const freq = 42 + (rpm / 2700) * 118;
      this.engineOsc.frequency.setTargetAtTime(freq, t, 0.1);
      this.engineOsc2.frequency.setTargetAtTime(freq * 2, t, 0.1);
    },

    /** Stall horn on or off (a steady reed tone while stalled). */
    setStallWarn(on) {
      if (!this.ctx || !this.warnGain) return;
      this.warnGain.gain.setTargetAtTime(on && this.sfxOn ? 0.1 : 0, this.ctx.currentTime, 0.05);
    },

    /** Three quick beeps: the gear warning. */
    gearBeep() {
      this.tone(1200, 0.09, 0.18, 'square', 0);
      this.tone(1200, 0.09, 0.18, 'square', 0.14);
      this.tone(1200, 0.09, 0.18, 'square', 0.28);
    },

    /** Two-note chime when a ring is flown. */
    chime() {
      this.tone(880, 0.12, 0.14, 'sine', 0);
      this.tone(1318, 0.16, 0.16, 'sine', 0.09);
    },

    /** Low thud for a touchdown. */
    thud() {
      this.tone(72, 0.25, 0.5, 'sine', 0);
    },

    /** Short click for buttons. */
    click() {
      this.tone(660, 0.05, 0.1, 'triangle', 0);
    },

    /** Noise burst for a crash. */
    crash() {
      if (!this.ctx || !this.master) return;
      try {
        const len = Math.floor(this.ctx.sampleRate * 0.5);
        const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        const gain = this.ctx.createGain();
        gain.gain.value = 0.5;
        src.connect(gain);
        gain.connect(this.master);
        src.start();
      } catch (err) {
        // Silence is fine.
      }
    },

    tone(freq, dur, vol, type, delay) {
      if (!this.ctx || !this.master || !this.sfxOn) return;
      try {
        const t0 = this.ctx.currentTime + delay;
        const osc = this.ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(t0);
        osc.stop(t0 + dur + 0.05);
      } catch (err) {
        // Silence is fine.
      }
    },

    setMuted(muted) {
      this.muted = muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.masterLevel(), this.ctx.currentTime, 0.05);
      }
    },
  };
  return sound;
}
