import diceRollCleanUrl from '../assets/audio/dice-roll-clean.mp3';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private diceDistanceGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private diceBuffer: AudioBuffer | null = null;
  private diceLoadStarted = false;
  private activeDiceSource: AudioBufferSourceNode | null = null;
  private diceFallbackAudio: HTMLAudioElement | null = null;
  private spatialScale = 1.0;
  private muted = false;
  private celebrationTimers: number[] = [];

  private ensureContext(): {
    ctx: AudioContext;
    master: GainNode;
    spatial: GainNode;
  } | null {
    if (this.muted || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, this.ctx.currentTime);
      compressor.knee.setValueAtTime(14, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      const master = this.ctx.createGain();
      master.gain.setValueAtTime(1.55, this.ctx.currentTime);
      master.connect(compressor);
      compressor.connect(this.ctx.destination);
      this.masterGain = master;

      const spatial = this.ctx.createGain();
      spatial.gain.setValueAtTime(this.spatialScale, this.ctx.currentTime);
      spatial.connect(master);
      this.diceDistanceGain = spatial;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.diceLoadStarted) {
      this.preloadDiceAudio(this.ctx);
    }

    if (!this.masterGain || !this.diceDistanceGain) return null;
    return {
      ctx: this.ctx,
      master: this.masterGain,
      spatial: this.diceDistanceGain,
    };
  }

  /**
   * Adjusts dice & board sound loudness smoothly based on camera distance to the center dice.
   * Closer camera -> louder (up to 1.55x); farther camera -> softer (down to 0.20x).
   */
  public setDiceDistance(distance: number, referenceDistance: number): void {
    const safeRef = Math.max(12, referenceDistance);
    const safeDist = Math.max(10, distance);
    const ratio = safeRef / safeDist;
    const nextScale = Math.min(1.55, Math.max(0.2, Math.pow(ratio, 1.15)));
    this.spatialScale = nextScale;

    if (this.ctx && this.diceDistanceGain) {
      this.diceDistanceGain.gain.setTargetAtTime(
        nextScale,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  private preloadDiceAudio(ctx: AudioContext): void {
    this.diceLoadStarted = true;
    try {
      const el = new Audio(diceRollCleanUrl);
      el.preload = 'auto';
      this.diceFallbackAudio = el;
    } catch {
      // ignore fallback audio init errors
    }

    void fetch(diceRollCleanUrl)
      .then((res) => res.arrayBuffer())
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        this.diceBuffer = decoded;
      })
      .catch(() => {
        this.diceLoadStarted = false;
      });
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopCelebration();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public stopCelebration(): void {
    for (const id of this.celebrationTimers) {
      window.clearTimeout(id);
    }
    this.celebrationTimers = [];
  }

  private scheduleNoiseBurst(
    ctx: AudioContext,
    master: GainNode,
    time: number,
    duration: number,
    freq: number,
    q: number,
    gainLevel: number,
    filterType: BiquadFilterType = 'bandpass'
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, time);
    filter.Q.setValueAtTime(q, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, gainLevel), time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);

    src.start(time);
    src.stop(time + duration + 0.01);
  }

  /**
   * Play noise-cleaned real dice roll sound scaled by camera proximity to the dice.
   */
  public playDiceRoll(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, spatial } = audio;
    const now = ctx.currentTime;

    if (this.activeDiceSource) {
      try {
        this.activeDiceSource.stop();
      } catch {
        // already stopped
      }
      this.activeDiceSource = null;
    }

    if (this.diceBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.diceBuffer;
      src.playbackRate.setValueAtTime(1.05, now);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(185, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(1.08, now);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(spatial);

      src.onended = () => {
        if (this.activeDiceSource === src) {
          this.activeDiceSource = null;
        }
      };
      this.activeDiceSource = src;
      src.start(now);
      return;
    }

    // Fallback on very first tap while AudioBuffer decodes
    try {
      const el = this.diceFallbackAudio
        ? (this.diceFallbackAudio.cloneNode(true) as HTMLAudioElement)
        : new Audio(diceRollCleanUrl);
      el.volume = Math.min(1, Math.max(0.16, 0.72 * this.spatialScale));
      el.playbackRate = 1.05;
      void el.play().catch(() => {
        // ignore autoplay rejections
      });
    } catch {
      // ignore
    }
  }

  /**
   * Crisp weighted landing thud as the 3D die touches down on the center medallion.
   */
  public playDiceLand(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, spatial } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.13);
    gain.gain.setValueAtTime(0.42, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(spatial);
    osc.start(now);
    osc.stop(now + 0.15);

    this.scheduleNoiseBurst(ctx, spatial, now, 0.04, 1500, 1.8, 0.24);
  }

  /**
   * Warm, unhurried wooden chess piece tap on square hop.
   */
  public playPawnHop(stepIndex: number): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, spatial } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 265 * Math.pow(1.045, Math.min(stepIndex, 6));
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.52, now + 0.095);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(spatial);
    osc.start(now);
    osc.stop(now + 0.12);

    this.scheduleNoiseBurst(ctx, spatial, now, 0.03, 980, 2.2, 0.16);
  }

  public playCapture(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, spatial } = audio;
    const now = ctx.currentTime;

    this.scheduleNoiseBurst(ctx, spatial, now, 0.09, 900, 1.2, 0.45);
    const notes = [480, 340, 210];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.14);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain);
      gain.connect(spatial);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  /**
   * Bright fanfare celebration when a single chess piece enters the final destination.
   */
  public playHomeReach(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, master } = audio;
    const now = ctx.currentTime;

    // Punchy celebratory drum accent
    this.playDholDagga(ctx, master, now, 0.55);
    this.playDholTilli(ctx, master, now + 0.09, 0.45);

    // Bright ascending celebratory arpeggio + sparkle chord
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const oscHarm = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      oscHarm.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      oscHarm.frequency.setValueAtTime(freq * 2, t);

      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);

      osc.connect(gain);
      oscHarm.connect(gain);
      gain.connect(master);

      osc.start(t);
      oscHarm.start(t);
      osc.stop(t + 0.4);
      oscHarm.stop(t + 0.4);
    });
  }

  /**
   * Dhol Bass Drum Head (Dagga): resonant punchy low pitch drop.
   */
  private playDholDagga(
    ctx: AudioContext,
    master: GainNode,
    time: number,
    volume = 0.78
  ): void {
    const osc = ctx.createOscillator();
    const bodyOsc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, time);
    osc.frequency.exponentialRampToValueAtTime(52, time + 0.14);

    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(220, time);
    bodyOsc.frequency.exponentialRampToValueAtTime(75, time + 0.08);

    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);

    osc.connect(gain);
    bodyOsc.connect(gain);
    gain.connect(master);

    osc.start(time);
    bodyOsc.start(time);
    osc.stop(time + 0.25);
    bodyOsc.stop(time + 0.25);
  }

  /**
   * Dhol High Treble Stick Slap (Tilli): crisp resonant wood-skin crack.
   */
  private playDholTilli(
    ctx: AudioContext,
    master: GainNode,
    time: number,
    volume = 0.56
  ): void {
    this.scheduleNoiseBurst(ctx, master, time, 0.065, 1950, 1.8, volume * 0.9);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560, time);
    osc.frequency.exponentialRampToValueAtTime(290, time + 0.055);
    gain.gain.setValueAtTime(volume * 0.75, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.09);
  }

  private playFanfareChord(
    ctx: AudioContext,
    master: GainNode,
    time: number,
    freqs: number[],
    duration: number
  ): void {
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, time);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, time);
      filter.frequency.exponentialRampToValueAtTime(950, time + duration);

      gain.gain.setValueAtTime(0.11, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);

      osc.start(time);
      osc.stop(time + duration + 0.02);
    }
  }

  /**
   * Grand Celebration when all 4 pawns reach the final destination:
   * energetic Punjabi Dhol beat groove + triumphant brass victory fanfare.
   */
  public playVictoryDholBeats(): void {
    this.stopCelebration();
    const audio = this.ensureContext();
    if (!audio) return;

    const scheduleBar = (barIndex: number) => {
      const barAudio = this.ensureContext();
      if (!barAudio || this.muted) return;
      const { ctx, master } = barAudio;
      const t0 = ctx.currentTime + 0.03;
      const step = 0.115; // Energetic ~130 BPM 16th-note Bhangra Dhol chaal

      // Classic energetic Dhol Chaal: DHUM - ta - DHUM - ta - DHUM-ta - DHUM - ta-ta!
      const pattern: { step: number; kind: 'dagga' | 'tilli' | 'both'; vol: number }[] = [
        { step: 0, kind: 'both', vol: 0.88 },
        { step: 2, kind: 'tilli', vol: 0.55 },
        { step: 3, kind: 'dagga', vol: 0.65 },
        { step: 4, kind: 'tilli', vol: 0.62 },
        { step: 6, kind: 'dagga', vol: 0.82 },
        { step: 7, kind: 'tilli', vol: 0.48 },
        { step: 8, kind: 'both', vol: 0.9 },
        { step: 10, kind: 'tilli', vol: 0.58 },
        { step: 11, kind: 'tilli', vol: 0.52 },
        { step: 12, kind: 'dagga', vol: 0.8 },
        { step: 13, kind: 'tilli', vol: 0.55 },
        { step: 14, kind: 'both', vol: 0.85 },
        { step: 15, kind: 'tilli', vol: 0.5 },
      ];

      for (const hit of pattern) {
        const ht = t0 + hit.step * step;
        if (hit.kind === 'dagga' || hit.kind === 'both') {
          this.playDholDagga(ctx, master, ht, hit.vol);
        }
        if (hit.kind === 'tilli' || hit.kind === 'both') {
          this.playDholTilli(ctx, master, ht, hit.vol * 0.72);
        }
      }

      // Layer celebratory brass victory chords on downbeats of bars 0 and 2
      if (barIndex === 0) {
        this.playFanfareChord(ctx, master, t0, [523.25, 659.25, 783.99], 0.45);
        this.playFanfareChord(ctx, master, t0 + step * 8, [587.33, 739.99, 880], 0.45);
      } else if (barIndex === 1) {
        this.playFanfareChord(ctx, master, t0, [659.25, 783.99, 1046.5], 0.65);
      } else if (barIndex === 2) {
        this.playFanfareChord(ctx, master, t0, [523.25, 783.99, 1046.5], 0.75);
      }
    };

    const barDurationMs = 16 * 115;
    scheduleBar(0);
    for (let bar = 1; bar < 4; bar++) {
      const id = window.setTimeout(() => {
        scheduleBar(bar);
      }, bar * barDurationMs);
      this.celebrationTimers.push(id);
    }
  }

  /**
   * Soft bubbly pop chime when a player sends an emoji reaction.
   */
  public playEmojiPop(): void {
    const audio = this.ensureContext();
    if (!audio) return;
    const { ctx, master } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.085);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1040, now + 0.03);
    osc2.frequency.exponentialRampToValueAtTime(1320, now + 0.11);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(master);

    osc.start(now);
    osc2.start(now + 0.03);
    osc.stop(now + 0.17);
    osc2.stop(now + 0.17);
  }
}

export const soundEngine = new SoundEngine();
