class CatAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private graphReady = false;
  private masterGain: GainNode | null = null;
  private currentIntensity = 0;
  private noiseBuffer: AudioBuffer | null = null;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.setPurrIntensity(0);
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.25);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private ensurePurrGraph(): boolean {
    if (!this.enabled) return false;
    const ctx = this.ensureAudioContext();
    if (!ctx) return false;
    if (this.graphReady) return true;

    const sampleRate = ctx.sampleRate;
    const bufLen = Math.floor(sampleRate * 3.0);
    const noiseBuf = ctx.createBuffer(1, bufLen, sampleRate);
    const data = noiseBuf.getChannelData(0);
    // Smooth warm noise buffer for organic feline throat & breath texture
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    // Layer 1: Warm chest rumble (~190 Hz)
    const warmFilter = ctx.createBiquadFilter();
    warmFilter.type = 'bandpass';
    warmFilter.frequency.value = 190;
    warmFilter.Q.value = 1.15;
    const warmGain = ctx.createGain();
    warmGain.gain.value = 1.45;

    // Layer 2: Soft breathy throat resonance (~520 Hz)
    const breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.value = 520;
    breathFilter.Q.value = 1.4;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.34;

    // 24.5 Hz feline purr flutter amplitude modulation (0.30 .. 1.00)
    const flutterGain = ctx.createGain();
    flutterGain.gain.value = 0.65;
    const flutterLfo = ctx.createOscillator();
    flutterLfo.type = 'sine';
    flutterLfo.frequency.value = 24.5;
    const flutterDepth = ctx.createGain();
    flutterDepth.gain.value = 0.35;
    flutterLfo.connect(flutterDepth);
    flutterDepth.connect(flutterGain.gain);

    // Slow cozy breathing cadence (~0.68 Hz: inhale/exhale swell)
    const breathCycleGain = ctx.createGain();
    breathCycleGain.gain.value = 0.76;
    const breathLfo = ctx.createOscillator();
    breathLfo.type = 'sine';
    breathLfo.frequency.value = 0.68;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.24;
    breathLfo.connect(breathDepth);
    breathDepth.connect(breathCycleGain.gain);

    // Soft lowpass polish so it sounds cozy on both speakers & headphones
    const polishFilter = ctx.createBiquadFilter();
    polishFilter.type = 'lowpass';
    polishFilter.frequency.value = 1400;

    // Master output gain (starts silent, ramps smoothly during petting)
    const master = ctx.createGain();
    master.gain.value = 0;

    noiseSrc.connect(warmFilter);
    warmFilter.connect(warmGain);
    warmGain.connect(flutterGain);

    noiseSrc.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(flutterGain);

    flutterGain.connect(breathCycleGain);
    breathCycleGain.connect(polishFilter);
    polishFilter.connect(master);
    master.connect(ctx.destination);

    noiseSrc.start();
    flutterLfo.start();
    breathLfo.start();

    this.masterGain = master;
    this.graphReady = true;
    return true;
  }

  /**
   * Smoothly drives real-time organic cat purring (0 = silent, 1 = full cozy purr).
   */
  public setPurrIntensity(intensity: number): void {
    const target = this.enabled ? Math.max(0, Math.min(1, intensity)) : 0;
    if (target <= 0.01 && !this.graphReady) return;
    if (Math.abs(target - this.currentIntensity) < 0.005) return;
    this.currentIntensity = target;

    if (target > 0.01 && !this.ensurePurrGraph()) return;
    if (!this.ctx || !this.masterGain) return;

    if (target > 0.01 && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const targetGain = target * 0.26;
    const timeConst = target > 0.01 ? 0.14 : 0.22;
    this.masterGain.gain.setTargetAtTime(targetGain, now, timeConst);
  }

  /**
   * Procedural mechanical switch & temple woodblock typing sounds (zero audio asset bloat).
   */
  public playTypingSound(soundId: string, vk = 0x41, privacy = false): void {
    if (!soundId || soundId === 'none') return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isBigKey = !privacy && (vk === 0x20 || vk === 0x0d || vk === 0x08 || vk === 0xa0 || vk === 0xa1);
    const jitter = privacy ? 1.0 : 0.96 + ((vk % 11) / 10) * 0.09;
    const pitch = isBigKey ? 0.84 : jitter;
    const noiseBuf = this.getNoiseBuffer(ctx);

    if (soundId === 'snd-mahjong') {
      // Hifi Mahjong thock: crisp short top-out transient + creamy mid-low triangle body
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920 * pitch, now);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.16, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.025);

      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(250 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(132 * pitch, now + 0.045);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, now);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.24, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
      osc.connect(lp);
      lp.connect(og);
      og.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.056);
    } else if (soundId === 'snd-blue') {
      // Crisp Cherry Blue clicky switch: sharp high-freq snap + secondary housing tap
      const snapSrc = ctx.createBufferSource();
      snapSrc.buffer = noiseBuf;
      const snapBp = ctx.createBiquadFilter();
      snapBp.type = 'bandpass';
      snapBp.frequency.setValueAtTime(4100 * pitch, now);
      snapBp.Q.value = 2.8;
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(0.22, now);
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
      snapSrc.connect(snapBp);
      snapBp.connect(snapGain);
      snapGain.connect(ctx.destination);
      snapSrc.start(now);
      snapSrc.stop(now + 0.018);

      const clickOsc = ctx.createOscillator();
      clickOsc.type = 'sine';
      clickOsc.frequency.setValueAtTime(2550 * pitch, now);
      clickOsc.frequency.exponentialRampToValueAtTime(1400 * pitch, now + 0.011);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.11, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.013);
      clickOsc.connect(cg);
      cg.connect(ctx.destination);
      clickOsc.start(now);
      clickOsc.stop(now + 0.015);

      const botSrc = ctx.createBufferSource();
      botSrc.buffer = noiseBuf;
      const botBp = ctx.createBiquadFilter();
      botBp.type = 'bandpass';
      botBp.frequency.setValueAtTime(1550 * pitch, now + 0.007);
      botBp.Q.value = 1.9;
      const botGain = ctx.createGain();
      botGain.gain.setValueAtTime(0.001, now);
      botGain.gain.setValueAtTime(0.14, now + 0.007);
      botGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      botSrc.connect(botBp);
      botBp.connect(botGain);
      botGain.connect(ctx.destination);
      botSrc.start(now + 0.007);
      botSrc.stop(now + 0.028);
    } else if (soundId === 'snd-wooden-fish') {
      // Electronic temple wooden fish: warm resonant wood tone + soft mallet tap
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(398 * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(368 * pitch, now + 0.115);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.26, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
      osc.connect(og);
      og.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);

      const over = ctx.createOscillator();
      over.type = 'triangle';
      over.frequency.setValueAtTime(802 * pitch, now);
      over.frequency.exponentialRampToValueAtTime(750 * pitch, now + 0.045);
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.08, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      over.connect(hg);
      hg.connect(ctx.destination);
      over.start(now);
      over.stop(now + 0.055);

      const tap = ctx.createBufferSource();
      tap.buffer = noiseBuf;
      const tapBp = ctx.createBiquadFilter();
      tapBp.type = 'bandpass';
      tapBp.frequency.setValueAtTime(1250, now);
      tapBp.Q.value = 2.1;
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.09, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.012);
      tap.connect(tapBp);
      tapBp.connect(tg);
      tg.connect(ctx.destination);
      tap.start(now);
      tap.stop(now + 0.015);
    }
  }

  /**
   * Subtle mechanical camera/timecard shutter tick played during the live pre-stamp action preview.
   */
  public playReelTickSound(): void {
    if (!this.enabled) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noiseBuf = this.getNoiseBuffer(ctx);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600, now);
    bp.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.012);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.015);
  }

  /**
   * Punchy multi-layer off-work punch-clock latch + heavy wooden ink-stamp slam + cheerful off-duty bell!
   */
  public playStampSlamSound(): void {
    if (!this.enabled) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noiseBuf = this.getNoiseBuffer(ctx);

    // 1) Crisp mechanical timecard slot latch ("咔嚓" at t = 0)
    const latchSrc = ctx.createBufferSource();
    latchSrc.buffer = noiseBuf;
    const latchBp = ctx.createBiquadFilter();
    latchBp.type = 'bandpass';
    latchBp.frequency.setValueAtTime(3100, now);
    latchBp.Q.value = 2.4;
    const latchGain = ctx.createGain();
    latchGain.gain.setValueAtTime(0.22, now);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    latchSrc.connect(latchBp);
    latchBp.connect(latchGain);
    latchGain.connect(ctx.destination);
    latchSrc.start(now);
    latchSrc.stop(now + 0.022);

    // 2) Heavy carved wooden stamp slamming onto thick cardstock ("咚！" at t + 14ms)
    const tSlam = now + 0.014;
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(165, tSlam);
    subOsc.frequency.exponentialRampToValueAtTime(42, tSlam + 0.13);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.42, tSlam);
    subGain.gain.exponentialRampToValueAtTime(0.001, tSlam + 0.15);
    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(tSlam);
    subOsc.stop(tSlam + 0.16);

    const woodOsc = ctx.createOscillator();
    woodOsc.type = 'triangle';
    woodOsc.frequency.setValueAtTime(240, tSlam);
    woodOsc.frequency.exponentialRampToValueAtTime(78, tSlam + 0.065);
    const woodGain = ctx.createGain();
    woodGain.gain.setValueAtTime(0.24, tSlam);
    woodGain.gain.exponentialRampToValueAtTime(0.001, tSlam + 0.075);
    woodOsc.connect(woodGain);
    woodGain.connect(ctx.destination);
    woodOsc.start(tSlam);
    woodOsc.stop(tSlam + 0.08);

    const thudNoise = ctx.createBufferSource();
    thudNoise.buffer = noiseBuf;
    const thudLp = ctx.createBiquadFilter();
    thudLp.type = 'lowpass';
    thudLp.frequency.setValueAtTime(520, tSlam);
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.28, tSlam);
    thudGain.gain.exponentialRampToValueAtTime(0.001, tSlam + 0.055);
    thudNoise.connect(thudLp);
    thudLp.connect(thudGain);
    thudGain.connect(ctx.destination);
    thudNoise.start(tSlam);
    thudNoise.stop(tSlam + 0.065);

    // 3) Bright off-work approval chime ("叮~" major fifth at t + 55ms)
    const freqs = [1046.5, 1567.98];
    freqs.forEach((f, idx) => {
      const tBell = now + 0.052 + idx * 0.032;
      const bell = ctx.createOscillator();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(f, tBell);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(idx === 0 ? 0.09 : 0.11, tBell);
      bg.gain.exponentialRampToValueAtTime(0.0008, tBell + 0.28);
      bell.connect(bg);
      bg.connect(ctx.destination);
      bell.start(tBell);
      bell.stop(tBell + 0.30);
    });
  }
}

export const catAudio = new CatAudio();
