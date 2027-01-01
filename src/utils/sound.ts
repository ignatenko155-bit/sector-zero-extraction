/* ==========================================================================
   SECTOR ZERO: EXTRACTION — процедурные звуки на Web Audio API
   Никаких внешних аудиофайлов: все эффекты синтезируются осцилляторами,
   шумовыми буферами и фильтрами «на лету».
   ========================================================================== */

export type SoundName =
  | 'click'
  | 'rotate'
  | 'place'
  | 'remove'
  | 'error'
  | 'buy'
  | 'sell'
  | 'loot'
  | 'combatHit'
  | 'combatMiss'
  | 'hurt'
  | 'extract'
  | 'death'
  | 'contract'
  | 'upgrade';

interface ToneOptions {
  type?: OscillatorType;
  /** Начальная частота, Гц. */
  freq: number;
  /** Конечная частота для плавного глиссандо, Гц. */
  endFreq?: number;
  duration: number;
  volume?: number;
  delay?: number;
  attack?: number;
}

interface NoiseOptions {
  duration: number;
  volume?: number;
  delay?: number;
  filterType?: BiquadFilterType;
  freqStart?: number;
  freqEnd?: number;
  q?: number;
}

const STORAGE_KEY = 'sector-zero:muted';
const MASTER_VOLUME = 0.55;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.muted = window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    } catch {
      /* localStorage может быть недоступен — молча продолжаем */
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.ctx.currentTime, 0.015);
    }
  }

  toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Разбудить AudioContext по жесту пользователя (если нужно заранее). */
  unlock(): void {
    this.ensureContext();
  }

  /** Создаёт AudioContext лениво, при первом звуке после жеста пользователя. */
  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return null;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  /** Короткий тон с ADSR-подобной огибающей. */
  private tone(ctx: AudioContext, out: AudioNode, opts: ToneOptions): void {
    const {
      type = 'sine',
      freq,
      endFreq = freq,
      duration,
      volume = 0.2,
      delay = 0,
      attack = 0.008,
    } = opts;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, freq), t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + duration);
    }

    const peak = Math.max(0.0002, volume);
    const attackEnd = t0 + Math.min(attack, duration * 0.5);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, attackEnd);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  /** Всплеск белого шума через фильтр — для удара, свиста, помех. */
  private noise(ctx: AudioContext, out: AudioNode, opts: NoiseOptions): void {
    const {
      duration,
      volume = 0.2,
      delay = 0,
      filterType = 'lowpass',
      freqStart = 1200,
      freqEnd = freqStart,
      q = 0.8,
    } = opts;
    const t0 = ctx.currentTime + delay;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.0001, volume), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.start(t0);
    source.stop(t0 + duration + 0.03);
  }

  /** Проиграть процедурный звук по имени. */
  play(name: SoundName): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    const out = this.master;
    if (!ctx || !out) return;

    switch (name) {
      case 'click':
        this.tone(ctx, out, { type: 'triangle', freq: 760, endFreq: 620, duration: 0.045, volume: 0.22 });
        break;

      case 'rotate':
        this.tone(ctx, out, { type: 'sine', freq: 440, endFreq: 620, duration: 0.05, volume: 0.18 });
        this.tone(ctx, out, { type: 'sine', freq: 620, endFreq: 820, duration: 0.05, volume: 0.14, delay: 0.045 });
        break;

      case 'place':
        this.tone(ctx, out, { type: 'sine', freq: 165, endFreq: 62, duration: 0.13, volume: 0.42 });
        this.noise(ctx, out, { duration: 0.05, volume: 0.16, filterType: 'lowpass', freqStart: 1800, freqEnd: 400 });
        break;

      case 'remove':
        this.tone(ctx, out, { type: 'sine', freq: 240, endFreq: 420, duration: 0.08, volume: 0.18 });
        break;

      case 'error':
        this.tone(ctx, out, { type: 'square', freq: 190, endFreq: 130, duration: 0.16, volume: 0.12 });
        this.tone(ctx, out, { type: 'square', freq: 150, endFreq: 100, duration: 0.16, volume: 0.09, delay: 0.07 });
        break;

      case 'buy':
        this.tone(ctx, out, { type: 'sine', freq: 880, duration: 0.08, volume: 0.14 });
        this.tone(ctx, out, { type: 'sine', freq: 1175, duration: 0.09, volume: 0.14, delay: 0.06 });
        this.tone(ctx, out, { type: 'sine', freq: 1568, duration: 0.14, volume: 0.12, delay: 0.12 });
        break;

      case 'sell':
        this.tone(ctx, out, { type: 'triangle', freq: 1175, duration: 0.08, volume: 0.14 });
        this.tone(ctx, out, { type: 'triangle', freq: 880, duration: 0.1, volume: 0.14, delay: 0.07 });
        this.tone(ctx, out, { type: 'sine', freq: 1318, duration: 0.16, volume: 0.1, delay: 0.14 });
        break;

      case 'loot':
        this.tone(ctx, out, { type: 'triangle', freq: 660, duration: 0.07, volume: 0.16 });
        this.tone(ctx, out, { type: 'triangle', freq: 880, duration: 0.07, volume: 0.16, delay: 0.055 });
        this.tone(ctx, out, { type: 'triangle', freq: 1320, duration: 0.12, volume: 0.14, delay: 0.11 });
        break;

      case 'combatHit':
        // Удар: шумовой хлёст + низкий «бум» + короткий металлический щелчок.
        this.noise(ctx, out, { duration: 0.16, volume: 0.34, filterType: 'bandpass', freqStart: 1400, freqEnd: 300, q: 0.7 });
        this.tone(ctx, out, { type: 'sine', freq: 140, endFreq: 42, duration: 0.22, volume: 0.45 });
        this.tone(ctx, out, { type: 'square', freq: 90, endFreq: 50, duration: 0.1, volume: 0.12 });
        break;

      case 'combatMiss':
        // Промах: свист пули.
        this.noise(ctx, out, { duration: 0.18, volume: 0.16, filterType: 'bandpass', freqStart: 1800, freqEnd: 400, q: 1.2 });
        break;

      case 'hurt':
        this.tone(ctx, out, { type: 'sawtooth', freq: 240, endFreq: 75, duration: 0.22, volume: 0.2 });
        this.noise(ctx, out, { duration: 0.08, volume: 0.14, filterType: 'lowpass', freqStart: 900, freqEnd: 200 });
        break;

      case 'extract': {
        // Успешная эвакуация: восходящее арпеджио + шумовой «луч» вертолёта.
        const notes = [392, 523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, index) => {
          this.tone(ctx, out, {
            type: 'triangle',
            freq,
            duration: 0.3,
            volume: 0.16,
            delay: index * 0.085,
            attack: 0.012,
          });
          this.tone(ctx, out, {
            type: 'sine',
            freq: freq / 2,
            duration: 0.32,
            volume: 0.08,
            delay: index * 0.085,
          });
        });
        this.tone(ctx, out, {
          type: 'sine',
          freq: 98,
          endFreq: 130.8,
          duration: 0.9,
          volume: 0.18,
          delay: 0.1,
          attack: 0.15,
        });
        this.noise(ctx, out, {
          duration: 0.75,
          volume: 0.07,
          filterType: 'bandpass',
          freqStart: 400,
          freqEnd: 3200,
          q: 0.9,
          delay: 0.05,
        });
        break;
      }

      case 'death':
        this.tone(ctx, out, { type: 'sawtooth', freq: 240, endFreq: 55, duration: 0.5, volume: 0.24 });
        this.tone(ctx, out, { type: 'square', freq: 120, endFreq: 40, duration: 0.5, volume: 0.12, delay: 0.12 });
        this.noise(ctx, out, { duration: 0.4, volume: 0.18, filterType: 'lowpass', freqStart: 600, freqEnd: 60 });
        break;

      case 'contract':
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
          this.tone(ctx, out, { type: 'triangle', freq, duration: 0.2, volume: 0.15, delay: index * 0.09 });
        });
        break;

      case 'upgrade':
        this.noise(ctx, out, { duration: 0.05, volume: 0.14, filterType: 'bandpass', freqStart: 2200, q: 2 });
        this.tone(ctx, out, { type: 'sine', freq: 330, endFreq: 660, duration: 0.2, volume: 0.18, delay: 0.04 });
        this.tone(ctx, out, { type: 'sine', freq: 660, endFreq: 990, duration: 0.18, volume: 0.12, delay: 0.14 });
        break;
    }
  }

  /* ---------- Удобные обёртки для основных игровых событий ---------- */

  click(): void {
    this.play('click');
  }

  rotate(): void {
    this.play('rotate');
  }

  place(): void {
    this.play('place');
  }

  combat(): void {
    this.play('combatHit');
  }

  extract(): void {
    this.play('extract');
  }
}

/** Единственный экземпляр звуковой системы на всё приложение. */
export const sound = new SoundEngine();

/** Быстрый вызов звука по имени. */
export function playSound(name: SoundName): void {
  sound.play(name);
}
