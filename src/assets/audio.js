const MAX_VOICES = 24;
const MASTER_LEVEL = 0.78;
const SFX_LEVEL = 0.82;
const AMBIENCE_LEVEL = 0.42;
const NOISE_SECONDS = 4;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);

function tone(frequency, duration, gain, options = {}) {
  return {
    kind: 'tone',
    frequency,
    endFrequency: options.endFrequency ?? frequency,
    wave: options.wave ?? 'sine',
    duration,
    gain,
    delay: options.delay ?? 0,
    attack: options.attack ?? 0.006,
    hold: options.hold ?? 0,
    release: options.release ?? Math.min(0.12, duration * 0.45),
    filter: options.filter,
    vibrato: options.vibrato,
  };
}

function noise(duration, gain, options = {}) {
  return {
    kind: 'noise',
    duration,
    gain,
    delay: options.delay ?? 0,
    attack: options.attack ?? 0.003,
    hold: options.hold ?? 0,
    release: options.release ?? Math.min(0.1, duration * 0.4),
    filter: options.filter ?? { type: 'lowpass', frequency: 2400, q: 0.7 },
  };
}

// Short, layered recipes keep every effect distinguishable without audio assets.
const SOUNDS = {
  gather: [
    noise(0.2, 0.13, { filter: { type: 'highpass', frequency: 1100, q: 0.5 } }),
    noise(0.13, 0.08, { delay: 0.09, filter: { type: 'bandpass', frequency: 2100, q: 0.8 } }),
    tone(410, 0.12, 0.055, { endFrequency: 330, wave: 'triangle' }),
  ],
  chop: [
    noise(0.13, 0.3, { filter: { type: 'lowpass', frequency: 1250, q: 0.9 } }),
    tone(125, 0.2, 0.24, { endFrequency: 62, wave: 'triangle', release: 0.16 }),
    tone(310, 0.13, 0.075, { endFrequency: 220, wave: 'sine', delay: 0.012 }),
  ],
  mine: [
    noise(0.16, 0.26, { filter: { type: 'bandpass', frequency: 1750, q: 0.65 } }),
    tone(94, 0.23, 0.22, { endFrequency: 48, wave: 'triangle' }),
    tone(1480, 0.32, 0.055, { endFrequency: 920, wave: 'sine', release: 0.28 }),
    tone(2210, 0.19, 0.025, { endFrequency: 1650, release: 0.16 }),
  ],
  craft: [
    noise(0.1, 0.09, { filter: { type: 'highpass', frequency: 1600 } }),
    tone(520, 0.16, 0.09, { wave: 'triangle', endFrequency: 430 }),
    tone(760, 0.2, 0.085, { delay: 0.11, wave: 'sine', endFrequency: 650 }),
    tone(1040, 0.28, 0.07, { delay: 0.23, wave: 'sine', endFrequency: 820 }),
  ],
  build: [
    noise(0.12, 0.24, { filter: { type: 'lowpass', frequency: 950 } }),
    tone(105, 0.2, 0.22, { endFrequency: 55, wave: 'triangle' }),
    tone(135, 0.18, 0.19, { delay: 0.17, endFrequency: 72, wave: 'triangle' }),
    noise(0.36, 0.075, { delay: 0.32, filter: { type: 'bandpass', frequency: 800, q: 0.6 } }),
  ],
  hurt: [
    tone(175, 0.34, 0.16, { endFrequency: 68, wave: 'sawtooth', filter: { type: 'lowpass', frequency: 720, q: 1.2 } }),
    noise(0.19, 0.13, { filter: { type: 'bandpass', frequency: 430, q: 0.8 } }),
    tone(88, 0.25, 0.1, { delay: 0.04, endFrequency: 52, wave: 'triangle' }),
  ],
  attack: [
    noise(0.28, 0.16, {
      attack: 0.09,
      hold: 0.04,
      release: 0.14,
      filter: { type: 'bandpass', frequency: 420, endFrequency: 2100, q: 0.7 },
    }),
    tone(210, 0.16, 0.045, { endFrequency: 90, wave: 'triangle', delay: 0.05 }),
  ],
  hit: [
    noise(0.18, 0.32, { filter: { type: 'lowpass', frequency: 1700, q: 0.8 } }),
    tone(82, 0.24, 0.25, { endFrequency: 42, wave: 'triangle' }),
    tone(260, 0.1, 0.075, { endFrequency: 150, wave: 'square' }),
  ],
  eat: [
    noise(0.12, 0.15, { filter: { type: 'bandpass', frequency: 1450, q: 0.7 } }),
    noise(0.15, 0.13, { delay: 0.16, filter: { type: 'bandpass', frequency: 1050, q: 0.9 } }),
    tone(240, 0.09, 0.04, { delay: 0.17, endFrequency: 180, wave: 'triangle' }),
  ],
  drink: [
    noise(0.42, 0.07, { attack: 0.08, hold: 0.13, filter: { type: 'bandpass', frequency: 620, q: 2.5 } }),
    tone(330, 0.11, 0.075, { endFrequency: 170, wave: 'sine', delay: 0.02 }),
    tone(270, 0.12, 0.07, { endFrequency: 145, wave: 'sine', delay: 0.18 }),
    tone(350, 0.1, 0.06, { endFrequency: 190, wave: 'sine', delay: 0.33 }),
  ],
  coin: [
    tone(1320, 0.22, 0.075, { endFrequency: 1280, release: 0.19 }),
    tone(1980, 0.16, 0.035, { release: 0.13 }),
    tone(1760, 0.34, 0.08, { delay: 0.085, endFrequency: 1700, release: 0.3 }),
    tone(2640, 0.22, 0.025, { delay: 0.085, release: 0.19 }),
  ],
  quest: [
    tone(523.25, 0.25, 0.085, { wave: 'triangle' }),
    tone(659.25, 0.26, 0.08, { delay: 0.12, wave: 'triangle' }),
    tone(783.99, 0.28, 0.075, { delay: 0.24, wave: 'triangle' }),
    tone(1046.5, 0.48, 0.07, { delay: 0.37, release: 0.38 }),
    tone(1567.98, 0.36, 0.025, { delay: 0.37, release: 0.3 }),
  ],
  click: [
    noise(0.035, 0.07, { filter: { type: 'highpass', frequency: 1900 } }),
    tone(920, 0.055, 0.065, { endFrequency: 650, wave: 'triangle', release: 0.04 }),
  ],
  death: [
    tone(220, 0.8, 0.12, { endFrequency: 82, wave: 'sawtooth', filter: { type: 'lowpass', frequency: 680, q: 1.4 } }),
    tone(146.8, 0.95, 0.09, { delay: 0.12, endFrequency: 55, wave: 'triangle', release: 0.7 }),
    noise(0.7, 0.06, { delay: 0.08, filter: { type: 'lowpass', frequency: 380 } }),
  ],
  thunder: [
    noise(2.9, 0.36, {
      attack: 0.025,
      hold: 0.16,
      release: 2.45,
      filter: { type: 'lowpass', frequency: 1700, endFrequency: 120, q: 0.8 },
    }),
    tone(47, 2.65, 0.19, { endFrequency: 29, wave: 'triangle', attack: 0.04, release: 2.25 }),
    tone(71, 2.2, 0.07, { endFrequency: 38, wave: 'sine', attack: 0.02, release: 1.9 }),
  ],
  night: [
    tone(4100, 0.075, 0.045, { endFrequency: 3500, wave: 'sine', attack: 0.009, hold: 0.025, release: 0.035 }),
    tone(4400, 0.07, 0.04, { delay: 0.115, endFrequency: 3800, wave: 'sine', attack: 0.008, hold: 0.022, release: 0.035 }),
    tone(3900, 0.08, 0.04, { delay: 0.23, endFrequency: 3300, wave: 'sine', attack: 0.009, hold: 0.028, release: 0.038 }),
  ],
};

const COOLDOWNS = {
  gather: 0.055, chop: 0.07, mine: 0.075, craft: 0.16, build: 0.12,
  hurt: 0.14, attack: 0.09, hit: 0.055, eat: 0.12, drink: 0.14,
  coin: 0.06, quest: 0.18, click: 0.035, death: 0.5, thunder: 0.7, night: 0.4,
};

export class AudioEngine {
  constructor() {
    this._muted = false;
    this._context = null;
    this._master = null;
    this._sfxBus = null;
    this._ambienceBus = null;
    this._noiseBuffer = null;
    this._voices = new Set();
    this._cooldowns = new Map();
    this._ambientSources = [];
    this._windGain = null;
    this._rainGain = null;
    this._rainLevel = 0;
    this._nightLevel = 0;
    this._cricketTimer = 0.6;
    this._chirps = new Set();
  }

  get muted() {
    return this._muted;
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    const context = this._context;
    if (!context || !this._master || context.state === 'closed') return;
    try {
      const now = context.currentTime;
      this._master.gain.cancelScheduledValues(now);
      this._master.gain.setTargetAtTime(this._muted ? 0 : MASTER_LEVEL, now, 0.018);
    } catch {
      // Audio is optional; a disconnected context must never break the game loop.
    }
  }

  async unlock() {
    const context = this._ensureContext();
    if (!context) return false;
    try {
      if (context.state !== 'running') await context.resume();
      this._ensureAmbience();
      return context.state === 'running';
    } catch {
      return false;
    }
  }

  update(dt, state = {}) {
    const context = this._context;
    if (!context || context.state !== 'running') return;
    const delta = clamp(finite(dt, 0), 0, 0.25);
    if (delta <= 0) return;

    const blend = finite(state.weatherBlend, state.weather === 'rain' ? 1 : 0);
    const rainTarget = clamp(blend, 0, 1);
    const minute = finite(state.clock, 12 * 60);
    const hour = ((minute / 60) % 24 + 24) % 24;
    const evening = clamp((hour - 18.5) / 1.5, 0, 1);
    const morning = clamp((6.5 - hour) / 1.5, 0, 1);
    const nightTarget = Math.max(evening, morning);
    const smoothing = 1 - Math.exp(-delta * 1.8);

    this._rainLevel += (rainTarget - this._rainLevel) * smoothing;
    this._nightLevel += (nightTarget - this._nightLevel) * smoothing;

    try {
      const now = context.currentTime;
      this._setTarget(this._windGain?.gain, 0.052 + this._rainLevel * 0.105, now, 0.22);
      this._setTarget(this._rainGain?.gain, this._rainLevel * 0.23, now, 0.16);
      this._setTarget(this._ambienceBus?.gain, AMBIENCE_LEVEL, now, 0.2);

      this._cricketTimer -= delta;
      if (this._cricketTimer <= 0) {
        if (this._nightLevel > 0.12 && this._chirps.size < 6) {
          this._chirp(this._nightLevel, Math.random() * 1.5 - 0.75);
        }
        this._cricketTimer = (0.75 + Math.random() * 1.25) / Math.max(0.35, this._nightLevel);
      }
    } catch {
      // Ignore device changes and browser-initiated context interruptions.
    }
  }

  play(name, options = {}) {
    if (this._muted || typeof name !== 'string') return false;
    const recipe = SOUNDS[name];
    const context = this._context;
    if (!recipe || !context || context.state !== 'running' || this._voices.size >= MAX_VOICES) return false;

    const settings = options && typeof options === 'object' ? options : {};
    const requestedVolume = settings.volume ?? settings.gain ?? 1;
    const volume = clamp(finite(requestedVolume, 1), 0, 1);
    if (volume <= 0) return false;
    const rate = clamp(finite(settings.rate ?? settings.pitch, 1), 0.5, 2);
    const pan = clamp(finite(settings.pan, 0), -1, 1);
    const now = context.currentTime;
    if (now - (this._cooldowns.get(name) ?? -Infinity) < (COOLDOWNS[name] ?? 0.04)) return false;

    let voice = null;
    try {
      this._cooldowns.set(name, now);
      const input = context.createGain();
      const output = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;
      input.gain.value = volume;
      if (output) {
        output.pan.value = pan;
        input.connect(output);
        output.connect(this._sfxBus);
      } else {
        input.connect(this._sfxBus);
      }
      voice = { input, output, sources: new Set(), released: false };
      this._voices.add(voice);
      for (const layer of recipe) this._startLayer(context, layer, voice, now, rate);
      return true;
    } catch {
      if (voice) this._releaseVoice(voice);
      return false;
    }
  }

  _ensureContext() {
    if (this._context?.state === 'running') return this._context;
    if (this._context?.state === 'closed') this._context = null;
    if (this._context) return this._context;

    const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (typeof AudioContextClass !== 'function') return null;
    let context;
    try {
      context = new AudioContextClass({ latencyHint: 'interactive' });
      const compressor = context.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 12;
      compressor.ratio.value = 12;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.18;
      const master = context.createGain();
      master.gain.value = this._muted ? 0 : MASTER_LEVEL;
      compressor.connect(master);
      master.connect(context.destination);
      const sfxBus = context.createGain();
      sfxBus.gain.value = SFX_LEVEL;
      sfxBus.connect(compressor);
      const ambienceBus = context.createGain();
      ambienceBus.gain.value = AMBIENCE_LEVEL;
      ambienceBus.connect(compressor);

      const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * NOISE_SECONDS), context.sampleRate);
      const samples = buffer.getChannelData(0);
      let previous = 0;
      for (let i = 0; i < samples.length; i += 1) {
        const white = Math.random() * 2 - 1;
        previous = previous * 0.35 + white * 0.65;
        samples[i] = previous * 0.72 + white * 0.28;
      }

      this._context = context;
      this._master = master;
      this._sfxBus = sfxBus;
      this._ambienceBus = ambienceBus;
      this._noiseBuffer = buffer;
      return context;
    } catch {
      try { context?.close(); } catch { /* No usable audio device. */ }
      this._context = null;
      this._master = null;
      this._sfxBus = null;
      this._ambienceBus = null;
      this._noiseBuffer = null;
      return null;
    }
  }

  _ensureAmbience() {
    const context = this._context;
    if (!context || context.state !== 'running' || this._windGain || !this._noiseBuffer) return;
    try {
      const wind = context.createBufferSource();
      wind.buffer = this._noiseBuffer;
      wind.loop = true;
      const windLow = context.createBiquadFilter();
      windLow.type = 'lowpass';
      windLow.frequency.value = 680;
      windLow.Q.value = 0.45;
      const windHigh = context.createBiquadFilter();
      windHigh.type = 'highpass';
      windHigh.frequency.value = 75;
      const windGain = context.createGain();
      windGain.gain.value = 0;
      wind.connect(windLow).connect(windHigh).connect(windGain).connect(this._ambienceBus);

      const lfo = context.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.13;
      const lfoDepth = context.createGain();
      lfoDepth.gain.value = 0.022;
      lfo.connect(lfoDepth).connect(windGain.gain);

      const rain = context.createBufferSource();
      rain.buffer = this._noiseBuffer;
      rain.loop = true;
      rain.playbackRate.value = 1.37;
      const rainHigh = context.createBiquadFilter();
      rainHigh.type = 'highpass';
      rainHigh.frequency.value = 950;
      const rainLow = context.createBiquadFilter();
      rainLow.type = 'lowpass';
      rainLow.frequency.value = 7200;
      rainLow.Q.value = 0.35;
      const rainGain = context.createGain();
      rainGain.gain.value = 0;
      rain.connect(rainHigh).connect(rainLow).connect(rainGain).connect(this._ambienceBus);

      wind.start();
      lfo.start();
      rain.start();
      this._ambientSources.push(wind, lfo, rain);
      this._windGain = windGain;
      this._rainGain = rainGain;
    } catch {
      // One-shot effects remain available if an ambient graph cannot be created.
    }
  }

  _startLayer(context, layer, voice, now, rate) {
    const start = now + layer.delay;
    const duration = layer.duration;
    const release = clamp(layer.release, 0.008, Math.max(0.008, duration - 0.01));
    const attack = clamp(layer.attack, 0.001, Math.max(0.001, duration - release - 0.005));
    const level = clamp(layer.gain, 0.0001, 0.4);
    let source;

    if (layer.kind === 'noise') {
      source = context.createBufferSource();
      source.buffer = this._noiseBuffer;
      source.loop = duration > this._noiseBuffer.duration;
      source.playbackRate.value = rate;
    } else {
      source = context.createOscillator();
      source.type = layer.wave;
      const startFrequency = Math.max(20, layer.frequency * rate);
      const endFrequency = Math.max(20, layer.endFrequency * rate);
      source.frequency.setValueAtTime(startFrequency, start);
      source.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
      if (layer.vibrato) {
        const lfo = context.createOscillator();
        const depth = context.createGain();
        lfo.frequency.value = layer.vibrato.frequency;
        depth.gain.value = layer.vibrato.depth * rate;
        lfo.connect(depth).connect(source.frequency);
        this._trackSource(lfo, voice, start, duration);
      }
    }

    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(level, start + attack);
    if (layer.hold > 0) envelope.gain.setValueAtTime(level, start + attack + Math.min(layer.hold, duration - release - attack));
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration - release);
    envelope.gain.linearRampToValueAtTime(0, start + duration);

    let tail = envelope;
    if (layer.filter) {
      const filter = context.createBiquadFilter();
      filter.type = layer.filter.type;
      filter.Q.value = finite(layer.filter.q, 0.7);
      filter.frequency.setValueAtTime(Math.max(20, layer.filter.frequency), start);
      if (Number.isFinite(layer.filter.endFrequency)) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, layer.filter.endFrequency), start + duration);
      }
      envelope.connect(filter);
      tail = filter;
    }
    tail.connect(voice.input);
    this._trackSource(source, voice, start, duration + 0.015);
  }

  _trackSource(source, voice, start, duration) {
    voice.sources.add(source);
    source.onended = () => {
      voice.sources.delete(source);
      try { source.disconnect(); } catch { /* Already disconnected. */ }
      if (voice.sources.size === 0) this._releaseVoice(voice);
    };
    source.start(start);
    source.stop(start + duration);
  }

  _releaseVoice(voice) {
    if (voice.released) return;
    voice.released = true;
    this._voices.delete(voice);
    for (const source of voice.sources) {
      source.onended = null;
      try { source.stop(); } catch { /* Source may have ended naturally. */ }
      try { source.disconnect(); } catch { /* Already disconnected. */ }
    }
    voice.sources.clear();
    try { voice.input.disconnect(); } catch { /* Already disconnected. */ }
    try { voice.output?.disconnect(); } catch { /* No panner on this browser. */ }
  }

  _chirp(level, pan) {
    const context = this._context;
    if (!context || context.state !== 'running') return;
    try {
      const now = context.currentTime;
      const panner = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = pan;
        panner.connect(this._ambienceBus);
      }
      let remaining = 3;
      for (let i = 0; i < 3; i += 1) {
        const start = now + i * (0.105 + Math.random() * 0.025);
        const duration = 0.065 + Math.random() * 0.025;
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(3700 + Math.random() * 1200, start);
        oscillator.frequency.exponentialRampToValueAtTime(3000 + Math.random() * 500, start + duration);
        envelope.gain.setValueAtTime(0.0001, start);
        envelope.gain.exponentialRampToValueAtTime(0.028 * level, start + 0.009);
        envelope.gain.setValueAtTime(0.028 * level, start + 0.032);
        envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        oscillator.connect(envelope);
        envelope.connect(panner ?? this._ambienceBus);
        oscillator.start(start);
        oscillator.stop(start + duration + 0.005);
        this._chirps.add(oscillator);
        oscillator.onended = () => {
          this._chirps.delete(oscillator);
          oscillator.disconnect();
          envelope.disconnect();
          remaining -= 1;
          if (remaining === 0) panner?.disconnect();
        };
      }
    } catch {
      // Insects are decorative; silence is preferable to interrupting gameplay.
    }
  }

  _setTarget(parameter, value, now, smoothing) {
    if (!parameter) return;
    parameter.setTargetAtTime(clamp(value, 0, 1), now, smoothing);
  }
}
