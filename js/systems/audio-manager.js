/**
 * All sound, synthesised with the Web Audio API. The audio context is created
 * only after the player interacts with the page (autoplay rules).
 */
import { EVENT_SOUNDS, SOUNDS } from './sound-library.js';

const MUSIC = Object.freeze({
  /** Seconds per eighth note (112 beats per minute). */
  step: 60 / 112 / 2,
  /** How far ahead notes are scheduled. */
  lookahead: 0.25,
  level: 0.55,
  // A minor, F, C, G: bass root and arpeggio notes in Hz.
  chords: [
    { bass: 110, notes: [220, 262, 330, 440] },
    { bass: 87.31, notes: [175, 220, 262, 349] },
    { bass: 130.81, notes: [196, 262, 330, 392] },
    { bass: 98, notes: [196, 247, 294, 392] },
  ],
});

const defaultContext = () => {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return Context ? new Context() : null;
};

export class AudioManager {
  #preferences;
  #createContext;
  #context = null;
  #master = null;
  #sfx = null;
  #music = null;
  #noise = null;
  #lastPlayed = new Map();
  #nextNoteTime = 0;
  #noteIndex = 0;
  #quiet = false;
  /** Number of times each sound was started (useful when testing). */
  played = {};

  constructor({ preferences, events = null, createContext = defaultContext }) {
    this.#preferences = preferences;
    this.#createContext = createContext;
    preferences.onChange?.(() => this.#applyVolumes());
    for (const [event, sound] of Object.entries(EVENT_SOUNDS)) events?.on(event, () => this.play(sound));
    events?.on('powerup:collect', ({ hazard }) => this.play(hazard ? 'hazard' : 'powerup'));
  }

  get context() {
    return this.#context;
  }

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (!this.#context) {
      try {
        this.#context = this.#createContext();
        if (this.#context) this.#buildGraph();
      } catch (error) {
        // The game is fully playable without sound.
        console.warn('Audio is unavailable', error);
        this.#context = null;
      }
    }
    this.resume();
  }

  resume() {
    if (this.#context?.state === 'suspended') this.#context.resume?.().catch(() => {});
  }

  suspend() {
    if (this.#context?.state === 'running') this.#context.suspend?.().catch(() => {});
  }

  /** Lowers the music while the game is paused. */
  setQuiet(quiet) {
    this.#quiet = quiet;
    this.#applyVolumes();
  }

  play(name) {
    const sound = SOUNDS[name];
    const context = this.#context;
    if (!sound || !context || context.state === 'suspended') return false;
    if (this.#preferences.get('muted')) return false;
    // Rate limit: a chain reaction must not stack dozens of identical voices.
    const now = context.currentTime;
    if (now - (this.#lastPlayed.get(name) ?? -Infinity) < sound.gap) return false;
    this.#lastPlayed.set(name, now);
    this.played[name] = (this.played[name] ?? 0) + 1;
    for (const layer of sound.layers) this.#voice(layer, now + (layer.at ?? 0), this.#sfx);
    return true;
  }

  /** Schedules the background music; call once per frame. */
  update() {
    const context = this.#context;
    if (!context || context.state !== 'running') return;
    if (!this.#preferences.get('music') || this.#preferences.get('muted')) {
      this.#nextNoteTime = 0;
      return;
    }
    const now = context.currentTime;
    // After a pause or a stall, continue from now instead of catching up.
    if (this.#nextNoteTime < now) this.#nextNoteTime = now + 0.05;
    while (this.#nextNoteTime < now + MUSIC.lookahead) {
      this.#scheduleNote(this.#noteIndex, this.#nextNoteTime);
      this.#noteIndex += 1;
      this.#nextNoteTime += MUSIC.step;
    }
  }

  #scheduleNote(index, time) {
    const chord = MUSIC.chords[Math.floor(index / 16) % MUSIC.chords.length];
    const beat = index % 16;
    if (beat % 4 === 0) {
      this.#voice({ wave: 'triangle', from: chord.bass, to: chord.bass, time: MUSIC.step * 3.2, gain: 0.34 }, time, this.#music);
    }
    const note = chord.notes[[0, 1, 2, 3, 2, 1, 2, 3][beat % 8]];
    this.#voice({ wave: 'sine', from: note * 2, to: note * 2, time: MUSIC.step * 1.5, gain: beat % 2 ? 0.07 : 0.11 }, time, this.#music);
    if (beat % 4 === 2) {
      this.#voice({ noise: true, filter: 'highpass', from: 6500, to: 6500, time: 0.05, gain: 0.07 }, time, this.#music);
    }
  }

  #buildGraph() {
    const context = this.#context;
    const compressor = context.createDynamicsCompressor();
    compressor.connect(context.destination);
    this.#master = context.createGain();
    this.#master.connect(compressor);
    this.#sfx = context.createGain();
    this.#sfx.connect(this.#master);
    this.#music = context.createGain();
    this.#music.connect(this.#master);

    this.#noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.#noise.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
    this.#applyVolumes(true);
  }

  #applyVolumes(immediate = false) {
    if (!this.#master) return;
    const get = (name) => this.#preferences.get(name);
    const set = (node, value) => {
      if (immediate) node.gain.value = value;
      else node.gain.setTargetAtTime(value, this.#context.currentTime, 0.04);
    };
    set(this.#master, get('muted') ? 0 : get('masterVolume'));
    set(this.#sfx, get('sfxVolume'));
    set(this.#music, get('music') ? get('musicVolume') * MUSIC.level * (this.#quiet ? 0.35 : 1) : 0);
  }

  #voice(layer, start, output) {
    const context = this.#context;
    const end = start + layer.time;
    const envelope = context.createGain();
    // A short attack and exponential release avoid clicks.
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(layer.gain, start + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    envelope.connect(output);

    let source;
    if (layer.noise) {
      source = context.createBufferSource();
      source.buffer = this.#noise;
      const filter = context.createBiquadFilter();
      filter.type = layer.filter;
      filter.frequency.setValueAtTime(layer.from, start);
      filter.frequency.exponentialRampToValueAtTime(layer.to, end);
      source.connect(filter);
      filter.connect(envelope);
    } else {
      source = context.createOscillator();
      source.type = layer.wave;
      source.frequency.setValueAtTime(layer.from, start);
      source.frequency.exponentialRampToValueAtTime(layer.to, end);
      source.connect(envelope);
    }
    source.onended = () => envelope.disconnect();
    source.start(start);
    source.stop(end + 0.02);
  }
}
