// Pure Web Audio procedural SFX engine for the Brothforge opening animation.
// Strictly SFX only — zero BGM, zero external audio files.
// Blends Brothforge Home's crystalline resonance with Workshop's metallic gear detents.

const ROOT_HZ = 92.4986; // F#2 tonal anchor from Brothforge Home

export class IntroSoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled = true;
  private disposed = false;

  // Continuous hold charge bed
  private holdNodes: {
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    air: AudioBufferSourceNode;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null = null;

  // Continuous bearing / turbine bed for ring acceleration & collar rotation
  private bearingNodes: {
    source: AudioBufferSourceNode;
    filter: BiquadFilterNode;
    gain: GainNode;
  } | null = null;

  private lastRingTickAt = 0;
  private lastRingAngleTick = 0;
  private lastCollarTickAt = 0;
  private lastCollarStep = 0;

  setEnabled(value: boolean) {
    this.enabled = value;
    if (this.master) this.master.gain.value = value ? 0.62 : 0;
    if (!value) this.stopAllContinuous();
  }

  isEnabled() {
    return this.enabled;
  }

  unlock(): boolean {
    if (this.disposed || !this.enabled || typeof window === 'undefined') return false;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return false;
      if (!this.ctx) {
        this.ctx = new Ctx({ latencyHint: 'interactive' });
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 12;
        comp.ratio.value = 4;
        comp.attack.value = 0.006;
        comp.release.value = 0.2;

        const master = this.ctx.createGain();
        master.gain.value = 0.62;
        master.connect(comp).connect(this.ctx.destination);
        this.master = master;

        // Deterministic pink-ish brushed noise buffer (2 seconds)
        const buf = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * 2), this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let seed = 4919;
        let low = 0;
        for (let i = 0; i < data.length; i += 1) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const white = seed / 2147483648 - 1;
          low = 0.96 * low + 0.04 * white;
          data[i] = low * 2.2 + 0.42 * white;
        }
        this.noise = buf;
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  private ready(): AudioContext | null {
    if (this.disposed || !this.enabled || !this.ctx || !this.master) return null;
    if (this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  // --- Phase 1: Hold Charge Resonance ---
  updateHold(progress: number, active: boolean) {
    const ctx = this.ready();
    if (!ctx || !this.master || !this.noise || !active) {
      this.stopHold();
      return;
    }
    const now = ctx.currentTime;
    if (!this.holdNodes) {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, now);
      filter.Q.value = 1.4;

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(ROOT_HZ, now);
      const osc1Gain = ctx.createGain();
      osc1Gain.gain.value = 0.48;

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(ROOT_HZ * 3, now);
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.24;

      const air = ctx.createBufferSource();
      air.buffer = this.noise;
      air.loop = true;
      const airGain = ctx.createGain();
      airGain.gain.value = 0.34;

      osc1.connect(osc1Gain).connect(filter);
      osc2.connect(osc2Gain).connect(filter);
      air.connect(airGain).connect(filter);
      filter.connect(gain).connect(this.master);

      osc1.start(now);
      osc2.start(now);
      air.start(now);
      this.holdNodes = { osc1, osc2, air, filter, gain };
    }

    const p = Math.max(0, Math.min(1, progress));
    const pulse = 0.78 + 0.22 * Math.sin(now * Math.PI * 2 * (2.2 + p * 5.8));
    this.holdNodes.gain.gain.setTargetAtTime((0.03 + p * 0.13) * pulse, now, 0.035);
    this.holdNodes.filter.frequency.setTargetAtTime(260 + p * 1450, now, 0.08);
    this.holdNodes.osc1.frequency.setTargetAtTime(ROOT_HZ * (1 + p * 0.14), now, 0.06);
    this.holdNodes.osc2.frequency.setTargetAtTime(ROOT_HZ * 3 * (1 + p * 0.24), now, 0.06);
  }

  stopHold() {
    if (!this.holdNodes || !this.ctx) return;
    const nodes = this.holdNodes;
    this.holdNodes = null;
    const now = this.ctx.currentTime;
    try {
      nodes.gain.gain.cancelScheduledValues(now);
      nodes.gain.gain.setTargetAtTime(0.0001, now, 0.02);
      const stopAt = now + 0.09;
      nodes.osc1.stop(stopAt);
      nodes.osc2.stop(stopAt);
      nodes.air.stop(stopAt);
      setTimeout(() => {
        try {
          nodes.osc1.disconnect();
          nodes.osc2.disconnect();
          nodes.air.disconnect();
          nodes.filter.disconnect();
          nodes.gain.disconnect();
        } catch { /* ignore */ }
      }, 150);
    } catch { /* ignore */ }
  }

  playCountdownTick(digit: number) {
    const ctx = this.ready();
    if (!ctx || !this.master) return false;
    const now = ctx.currentTime;
    // Ascending tension from 3 -> 2 -> 1
    const base = digit === 1 ? 880 : digit === 2 ? 740 : 620;
    this.triggerMetallicTick(ctx, now, [base, base * 2.1], 0.052, 0.065);
    return true;
  }

  playRollback() {
    this.stopHold();
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(ROOT_HZ * 3, now);
    osc.frequency.exponentialRampToValueAtTime(ROOT_HZ * 1.4, now + 0.24);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.28);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }

  // --- Phase 2: Crystalline Mineral Shatter ---
  playShatter() {
    this.stopHold();
    const ctx = this.ready();
    if (!ctx || !this.master || !this.noise) return;
    const now = ctx.currentTime;

    // 1. Filtered crystalline fracture burst
    const burst = ctx.createBufferSource();
    burst.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2900, now);
    bp.frequency.exponentialRampToValueAtTime(980, now + 0.34);
    bp.Q.value = 0.7;
    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.0001, now);
    burstGain.gain.linearRampToValueAtTime(0.24, now + 0.006);
    burstGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    burst.connect(bp).connect(burstGain).connect(this.master);
    burst.start(now);
    burst.stop(now + 0.38);
    burst.onended = () => { burst.disconnect(); bp.disconnect(); burstGain.disconnect(); };

    // 2. Sculptural low-end body thump
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(248, now);
    body.frequency.exponentialRampToValueAtTime(74, now + 0.38);
    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.18, now + 0.008);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    body.connect(bodyGain).connect(this.master);
    body.start(now);
    body.stop(now + 0.44);
    body.onended = () => { body.disconnect(); bodyGain.disconnect(); };

    // 3. Delicate high mineral shard glints
    const pings = [
      [0.012, 1560, 0.032],
      [0.048, 2120, 0.024],
      [0.095, 2680, 0.018],
    ] as const;
    for (const [delay, freq, peak] of pings) {
      this.triggerMetallicTick(ctx, now + delay, [freq, freq * 1.48], peak, 0.085);
    }

    this.lastRingAngleTick = 0;
    this.lastCollarStep = 0;
  }

  // --- Phase 3: Accelerating Converging Ring (speed-coupled bearing + ratchet ticks) ---
  updateRingMotion(ringAngleRad: number, angularSpeedRadPerSec: number, intensity: number) {
    const ctx = this.ready();
    if (!ctx || !this.master || !this.noise) return;

    const now = ctx.currentTime;
    const speedNorm = Math.max(0, Math.min(1, (angularSpeedRadPerSec - 2) / 22));

    // Continuous brushed bearing turbine whirr
    if (!this.bearingNodes && intensity > 0.04) {
      const source = ctx.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(640, now);
      filter.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      source.connect(filter).connect(gain).connect(this.master);
      source.start(now);
      this.bearingNodes = { source, filter, gain };
    }
    if (this.bearingNodes) {
      const targetGain = intensity > 0.02 ? (0.012 + speedNorm * 0.075) * intensity : 0.0001;
      this.bearingNodes.gain.gain.setTargetAtTime(targetGain, now, 0.03);
      this.bearingNodes.filter.frequency.setTargetAtTime(580 + speedNorm * 2350, now, 0.045);
    }

    // Accelerating metallic gear ratchet ticks tied to swept angle
    const tickSpacingRad = 0.58;
    const step = Math.floor(ringAngleRad / tickSpacingRad);
    const minInterval = Math.max(0.026, 0.09 - speedNorm * 0.06);
    if (intensity > 0.08 && step !== this.lastRingAngleTick && now - this.lastRingTickAt >= minInterval) {
      this.lastRingAngleTick = step;
      this.lastRingTickAt = now;
      const f1 = 680 + speedNorm * 620;
      const f2 = 1480 + speedNorm * 1180;
      this.triggerMetallicTick(ctx, now, [f1, f2], 0.022 + speedNorm * 0.026, 0.042);
    }
  }

  // --- Phase 4: Centripetal Ring Absorption ---
  playAbsorb() {
    const ctx = this.ready();
    if (!ctx || !this.master || !this.noise) return;
    const now = ctx.currentTime;

    // Inward magnetic intake sweep
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.34);
    filter.Q.value = 1.8;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    whoosh.connect(filter).connect(gain).connect(this.master);
    whoosh.start(now);
    whoosh.stop(now + 0.4);
    whoosh.onended = () => { whoosh.disconnect(); filter.disconnect(); gain.disconnect(); };

    // Core ingest lock tone
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(148, now + 0.34);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(0.095, now + 0.15);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
    osc.connect(oscGain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.4);
    osc.onended = () => { osc.disconnect(); oscGain.disconnect(); };
  }

  // --- Phase 5 & 6: Twin Mechanical Collar Rotation (decelerating gear clicks) ---
  updateCollarMotion(combinedAngleDeg: number, speedDegPerSec: number) {
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const speedNorm = Math.max(0, Math.min(1, Math.abs(speedDegPerSec) / 360));

    if (this.bearingNodes) {
      this.bearingNodes.gain.gain.setTargetAtTime(Math.max(0.0001, speedNorm * 0.032), now, 0.04);
      this.bearingNodes.filter.frequency.setTargetAtTime(820 + speedNorm * 680, now, 0.05);
    }

    // Authentic 14° mechanical gear tooth detents as the collars slow down
    const step = Math.floor(Math.abs(combinedAngleDeg) / 14);
    if (step !== this.lastCollarStep && now - this.lastCollarTickAt >= 0.042 && speedNorm > 0.035) {
      this.lastCollarStep = step;
      this.lastCollarTickAt = now;
      this.triggerMetallicTick(ctx, now, [760, 1620], 0.018 + speedNorm * 0.022, 0.054);
    }
  }

  playUpperCollarEngage() {
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    // Crisp ceramic-metal clutch engagement
    this.triggerMetallicTick(ctx, now, [520, 1140], 0.068, 0.075);
  }

  // --- Phase 7: Four Chamfered Cards Unfurl & Master Alignment Lock ---
  playCardReveal(index: number) {
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    const table: readonly [number, number][] = [
      [587.33, 1280], // D5
      [659.25, 1440], // E5
      [783.99, 1710], // G5
      [880.00, 1920], // A5
    ];
    const pair = table[index % table.length];
    this.triggerMetallicTick(ctx, now, pair, 0.048, 0.068);
  }

  playFinalLock() {
    this.stopBearing();
    const ctx = this.ready();
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    // Heavy precision vernier detent lock
    this.triggerMetallicTick(ctx, now, [540, 1180], 0.074, 0.085);
  }

  private triggerMetallicTick(
    ctx: AudioContext,
    now: number,
    frequencies: readonly [number, number],
    peakGain: number,
    duration: number,
  ) {
    if (!this.master) return;
    try {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain), now + 0.0025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      gain.connect(this.master);

      for (const freq of frequencies) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.84, now + duration * 0.88);
        osc.connect(gain);
        osc.start(now);
        osc.stop(now + duration + 0.012);
        osc.onended = () => osc.disconnect();
      }

      if (this.noise) {
        const tap = ctx.createBufferSource();
        const hp = ctx.createBiquadFilter();
        tap.buffer = this.noise;
        hp.type = 'highpass';
        hp.frequency.value = 1950;
        tap.connect(hp).connect(gain);
        tap.start(now, Math.random() * 0.8, 0.016);
        tap.onended = () => { tap.disconnect(); hp.disconnect(); };
      }
      setTimeout(() => { try { gain.disconnect(); } catch { /* ignore */ } }, Math.ceil((duration + 0.08) * 1000));
    } catch { /* ignore */ }
  }

  stopBearing() {
    if (!this.bearingNodes || !this.ctx) return;
    const nodes = this.bearingNodes;
    this.bearingNodes = null;
    const now = this.ctx.currentTime;
    try {
      nodes.gain.gain.cancelScheduledValues(now);
      nodes.gain.gain.setTargetAtTime(0.0001, now, 0.025);
      nodes.source.stop(now + 0.11);
      setTimeout(() => {
        try {
          nodes.source.disconnect();
          nodes.filter.disconnect();
          nodes.gain.disconnect();
        } catch { /* ignore */ }
      }, 170);
    } catch { /* ignore */ }
  }

  stopAllContinuous() {
    this.stopHold();
    this.stopBearing();
  }

  dispose() {
    this.disposed = true;
    this.stopAllContinuous();
    if (this.ctx) void this.ctx.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }
}
