import type { EventBus } from '@/core/EventBus';
import type { GameContext, System } from '@/core/GameContext';
import { ServiceKey } from '@/core/GameContext';
import type { GameStore } from '@/core/GameStore';
import { clamp01 } from '@/utils/math';

export const AUDIO_SERVICE = new ServiceKey<AudioSystem>('AudioSystem');

/** How a cue is synthesised. Pure data, so adding a sound is one entry. */
interface SfxRecipe {
  readonly type: OscillatorType | 'noise';
  /** Starting frequency in Hz. Ignored for noise. */
  readonly frequency: number;
  /** Frequency at the end of the sweep. */
  readonly endFrequency?: number;
  readonly durationMs: number;
  readonly gain: number;
  /** Low-pass cutoff. Rounds off harshness on the noise-based hits. */
  readonly filterHz?: number;
  /** Attack time as a fraction of duration. Short = percussive. */
  readonly attack?: number;
}

/**
 * Every sound in the game, described rather than recorded.
 *
 * Synthesising keeps the bundle asset-free, but it also happens to be the
 * right call for a fighting game prototype: pitch, length and punch are the
 * exact parameters you want to tune while tuning combat feel, and here they
 * are numbers next to the frame data instead of a request to an audio editor.
 */
const SFX: Readonly<Record<string, SfxRecipe>> = {
  swing: { type: 'noise', frequency: 0, durationMs: 90, gain: 0.16, filterHz: 2200, attack: 0.05 },
  hit: {
    type: 'square',
    frequency: 220,
    endFrequency: 90,
    durationMs: 130,
    gain: 0.3,
    attack: 0.01,
  },
  signature: { type: 'sawtooth', frequency: 160, endFrequency: 420, durationMs: 260, gain: 0.26 },
  signatureHit: {
    type: 'sawtooth',
    frequency: 320,
    endFrequency: 70,
    durationMs: 280,
    gain: 0.36,
    attack: 0.01,
  },
  ko: { type: 'sawtooth', frequency: 420, endFrequency: 48, durationMs: 620, gain: 0.4 },
  dodge: { type: 'sine', frequency: 640, endFrequency: 1180, durationMs: 130, gain: 0.14 },
  jump: { type: 'sine', frequency: 380, endFrequency: 620, durationMs: 100, gain: 0.12 },
  swap: { type: 'triangle', frequency: 520, endFrequency: 840, durationMs: 180, gain: 0.2 },
  deploy: { type: 'triangle', frequency: 300, endFrequency: 760, durationMs: 320, gain: 0.24 },
  uiMove: { type: 'square', frequency: 620, durationMs: 45, gain: 0.1 },
  uiConfirm: { type: 'square', frequency: 780, endFrequency: 1180, durationMs: 120, gain: 0.15 },
  uiBack: { type: 'square', frequency: 420, endFrequency: 260, durationMs: 110, gain: 0.13 },
  victory: { type: 'triangle', frequency: 520, endFrequency: 1040, durationMs: 700, gain: 0.3 },
  defeat: { type: 'triangle', frequency: 400, endFrequency: 130, durationMs: 900, gain: 0.28 },
};

/**
 * Web Audio playback for cues and a simple looping music bed.
 *
 * The AudioContext is created lazily and resumed on the first user gesture,
 * because browsers refuse to start audio before one. Every cue is a
 * short-lived oscillator or noise burst that disposes itself, so there is no
 * pooling to manage and no way for a long fight to leak nodes.
 */
export class AudioSystem implements System {
  readonly id = 'AudioSystem';

  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicNodes: { oscillators: OscillatorNode[]; timer: number } | null = null;
  private currentTrack: string | null = null;

  private store!: GameStore;
  private bus!: EventBus;
  /** Noise buffer, generated once and reused by every swing. */
  private noiseBuffer: AudioBuffer | null = null;

  init(context: GameContext): void {
    this.store = context.store;
    this.bus = context.bus;

    this.bus.on('audio:sfx', ({ cue, volume, detune }) => this.play(cue, volume, detune));
    this.bus.on('audio:music', ({ track }) => this.setMusic(track));

    // Browsers block audio until a gesture; unlock on the first one we see.
    const unlock = (): void => {
      void this.ensureContext()?.resume();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    this.store.subscribe(() => this.applyVolumes());
  }

  destroy(): void {
    this.stopMusic();
    void this.context?.close();
    this.context = null;
  }

  /** Play a named cue. Unknown cues are ignored rather than throwing. */
  play(cue: string, volumeScale = 1, detune = 0): void {
    const recipe = SFX[cue];
    if (!recipe) return;

    const audio = this.ensureContext();
    if (!audio || !this.sfxGain) return;
    if (audio.state === 'suspended') return;

    const now = audio.currentTime;
    const duration = recipe.durationMs / 1000;
    const envelope = audio.createGain();
    const attack = (recipe.attack ?? 0.02) * duration;

    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, recipe.gain * volumeScale),
      now + attack,
    );
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    let source: AudioNode;
    if (recipe.type === 'noise') {
      const noise = audio.createBufferSource();
      noise.buffer = this.getNoiseBuffer(audio);
      noise.start(now);
      noise.stop(now + duration);
      source = noise;
    } else {
      const oscillator = audio.createOscillator();
      oscillator.type = recipe.type;
      oscillator.frequency.setValueAtTime(recipe.frequency, now);
      if (recipe.endFrequency !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(
          Math.max(20, recipe.endFrequency),
          now + duration,
        );
      }
      oscillator.detune.setValueAtTime(detune, now);
      oscillator.start(now);
      oscillator.stop(now + duration);
      source = oscillator;
    }

    if (recipe.filterHz !== undefined) {
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(recipe.filterHz, now);
      source.connect(filter);
      filter.connect(envelope);
    } else {
      source.connect(envelope);
    }
    envelope.connect(this.sfxGain);
  }

  /**
   * Start or stop the background bed.
   *
   * The "music" is a slow chord that re-triggers on a timer — enough to make
   * the menus feel less empty without pretending to be a soundtrack. Real
   * tracks would replace this method and nothing else.
   */
  setMusic(track: string | null): void {
    if (track === this.currentTrack) return;
    this.currentTrack = track;
    this.stopMusic();
    if (!track) return;

    const audio = this.ensureContext();
    const musicGain = this.musicGain;
    if (!audio || !musicGain) return;

    const chords: Record<string, number[]> = {
      menu: [146.83, 220.0, 261.63],
      battle: [110.0, 164.81, 196.0],
      result: [174.61, 261.63, 349.23],
    };
    const notes = chords[track] ?? chords.menu ?? [];

    const oscillators = notes.map((frequency, index) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = index === 0 ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
      gain.gain.setValueAtTime(0.06 / (index + 1), audio.currentTime);
      oscillator.connect(gain);
      gain.connect(musicGain);
      oscillator.start();
      return oscillator;
    });

    // A slow detune wander stops the pad sounding like a stuck tone.
    const timer = window.setInterval(() => {
      const time = this.context?.currentTime ?? 0;
      oscillators.forEach((oscillator, index) => {
        oscillator.detune.setTargetAtTime(Math.sin(time / 4 + index) * 12, time, 1.5);
      });
    }, 500);

    this.musicNodes = { oscillators, timer };
  }

  private stopMusic(): void {
    if (!this.musicNodes) return;
    clearInterval(this.musicNodes.timer);
    for (const oscillator of this.musicNodes.oscillators) {
      try {
        oscillator.stop();
      } catch {
        // Already stopped — nothing to do.
      }
    }
    this.musicNodes = null;
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    try {
      const audio = new AudioContext();
      this.masterGain = audio.createGain();
      this.sfxGain = audio.createGain();
      this.musicGain = audio.createGain();
      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(audio.destination);
      this.context = audio;
      this.applyVolumes();
      return audio;
    } catch (error) {
      console.warn('[AudioSystem] Web Audio unavailable; running silent.', error);
      return null;
    }
  }

  private applyVolumes(): void {
    if (!this.context || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const { masterVolume, sfxVolume, musicVolume } = this.store.getState().settings;
    const now = this.context.currentTime;
    this.masterGain.gain.setTargetAtTime(clamp01(masterVolume), now, 0.05);
    this.sfxGain.gain.setTargetAtTime(clamp01(sfxVolume), now, 0.05);
    this.musicGain.gain.setTargetAtTime(clamp01(musicVolume), now, 0.05);
  }

  private getNoiseBuffer(audio: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = Math.floor(audio.sampleRate * 0.4);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      // Decaying white noise: the tail is what makes it read as a swing.
      channel[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    this.noiseBuffer = buffer;
    return buffer;
  }
}
