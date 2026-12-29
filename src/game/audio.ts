// 使用 Web Audio 即时合成原创切果、连斩和炸弹音效，无需音频下载。
/** 管理只在用户操作后启动的音频上下文。 */
export class GameAudio {
  private context: AudioContext | null = null;
  private active = true;

  get enabled(): boolean { return this.active; }

  /** 静音时结束正在播放的音效，并立即解除引用，允许快速重新开启。 */
  set enabled(value: boolean) {
    this.active = value;
    if (value || !this.context) return;
    const context = this.context;
    this.context = null;
    if (context.state !== 'closed') {
      void context.close().catch((error: unknown): void => { console.warn('[audio] Unable to close audio context.', error); });
    }
  }

  /** 解锁音频；不支持音频的浏览器静默降级。 */
  unlock(): void {
    if (!this.enabled) return;
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
    } catch (error) { console.warn('[audio] Web Audio unavailable.', error); }
  }

  /** 通过有限时长振荡器播放单个音符并自动释放节点。 */
  private tone(frequency: number, end: number, duration: number, wave: OscillatorType, gain: number): void {
    if (!this.enabled || !this.context || this.context.state !== 'running') return;
    const oscillator = this.context.createOscillator();
    const volume = this.context.createGain();
    const now = this.context.currentTime;
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration);
    volume.gain.setValueAtTime(gain, now);
    volume.gain.exponentialRampToValueAtTime(0.001, now + duration);
    oscillator.connect(volume).connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
    oscillator.onended = (): void => { oscillator.disconnect(); volume.disconnect(); };
  }

  /** 生成带轻微音高变化的果肉切开声。 */
  slice(combo: number): void { this.tone(380 + combo * 55, 95, 0.13, 'triangle', 0.12); }
  /** 播放炸弹低频冲击声。 */
  bomb(): void { this.tone(100, 25, 0.5, 'sawtooth', 0.12); }
  /** 播放按钮及倒数提示音。 */
  tick(): void { this.tone(580, 740, 0.1, 'sine', 0.065); }
  /** 播放连斩奖励提示。 */
  combo(): void { this.tone(740, 1320, 0.28, 'sine', 0.08); }
}
