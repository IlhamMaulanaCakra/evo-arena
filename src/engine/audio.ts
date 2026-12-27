/** Procedural Web Audio API Dark Alchemy Synthesizer (lazy-unlocked, mute & BGM toggle). */
export class AlchemyAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  public muted = false;
  public bgmEnabled = true;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bossIntensity = false;

  unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.32;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.bgmEnabled && this.bgmTimer === null) {
        this.startBgmLoop();
      }
    } catch {
      // Safe no-op in headless/restricted audio environments
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.04);
    }
  }

  setBgmEnabled(enabled: boolean): void {
    this.bgmEnabled = enabled;
    if (!enabled && this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    } else if (enabled && this.ctx && this.bgmTimer === null) {
      this.startBgmLoop();
    }
  }

  setBossIntensity(isBoss: boolean): void {
    this.bossIntensity = isBoss;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.2
  ): void {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private startBgmLoop(): void {
    if (this.bgmTimer !== null) return;
    const scaleNormal = [146.83, 174.61, 220.0, 207.65, 164.81, 146.83, 130.81, 164.81]; // D minor dark alchemy
    const scaleBoss = [146.83, 155.56, 220.0, 233.08, 196.0, 155.56, 130.81, 146.83];
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || !this.bgmEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const notes = this.bossIntensity ? scaleBoss : scaleNormal;
      const note = notes[this.bgmStep % notes.length];
      this.tone(note, note * 0.995, this.bossIntensity ? 0.22 : 0.34, 'triangle', 0.055);
      if (this.bgmStep % 2 === 0) {
        this.tone(note * 0.5, note * 0.5, 0.36, 'sine', 0.075);
      }
      if (this.bossIntensity && this.bgmStep % 4 === 2) {
        this.tone(note * 2, note * 1.98, 0.16, 'sawtooth', 0.025);
      }
      this.bgmStep += 1;
    }, 280);
  }

  playShoot(hero: 'knight' | 'witch'): void {
    if (hero === 'knight') this.tone(280, 120, 0.075, 'sawtooth', 0.07);
    else this.tone(660, 420, 0.06, 'sine', 0.065);
  }

  playHit(): void {
    this.tone(190, 95, 0.05, 'square', 0.045);
  }

  playCrit(): void {
    this.tone(740, 1180, 0.09, 'triangle', 0.12);
  }

  playOvercrit(): void {
    this.tone(520, 1320, 0.16, 'sawtooth', 0.14);
    this.tone(880, 1760, 0.14, 'triangle', 0.11);
  }

  playGraze(comboMult: number): void {
    const base = 600 + Math.min(500, (comboMult - 1) * 140);
    this.tone(base, base * 1.25, 0.055, 'sine', 0.08);
  }

  playDash(): void {
    this.tone(320, 110, 0.14, 'sawtooth', 0.11);
  }

  playDeflect(): void {
    this.tone(920, 1480, 0.1, 'triangle', 0.14);
  }

  playBomb(): void {
    this.tone(180, 38, 0.55, 'sawtooth', 0.28);
    this.tone(640, 120, 0.42, 'triangle', 0.2);
  }

  playPlayerHurt(): void {
    this.tone(210, 65, 0.28, 'sawtooth', 0.24);
  }

  playEnemyDie(): void {
    this.tone(260, 72, 0.16, 'triangle', 0.13);
  }

  playPillarHit(broken: boolean): void {
    if (broken) {
      this.tone(140, 36, 0.42, 'sawtooth', 0.24);
    } else {
      this.tone(220, 90, 0.12, 'square', 0.11);
    }
  }

  playBossWarning(): void {
    this.tone(196, 130.8, 0.42, 'sawtooth', 0.22);
    window.setTimeout(() => this.tone(196, 110, 0.5, 'sawtooth', 0.22), 260);
  }

  playEvolution(): void {
    const arp = [293.66, 349.23, 440, 587.33];
    arp.forEach((f, i) => {
      window.setTimeout(() => this.tone(f, f * 1.02, 0.24, 'triangle', 0.14), i * 85);
    });
  }

  playCardPick(isCursed: boolean): void {
    if (isCursed) {
      this.tone(233, 146, 0.28, 'sawtooth', 0.18);
      window.setTimeout(() => this.tone(311, 220, 0.24, 'triangle', 0.14), 100);
    } else {
      this.tone(523.25, 783.99, 0.18, 'triangle', 0.15);
    }
  }

  playShrineResult(outcome: 'jackpot' | 'mixed' | 'wrath'): void {
    if (outcome === 'jackpot') {
      [523, 659, 784, 1046].forEach((f, i) =>
        window.setTimeout(() => this.tone(f, f, 0.22, 'triangle', 0.16), i * 70)
      );
    } else if (outcome === 'mixed') {
      this.tone(392, 523, 0.22, 'sine', 0.15);
    } else {
      this.tone(146, 73, 0.45, 'sawtooth', 0.24);
    }
  }

  playChestPickup(): void {
    [440, 587, 880, 1174].forEach((f, i) =>
      window.setTimeout(() => this.tone(f, f * 1.03, 0.2, 'triangle', 0.16), i * 60)
    );
  }

  playTandemMark(): void {
    this.tone(880, 1174, 0.12, 'sine', 0.11);
  }

  dispose(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
