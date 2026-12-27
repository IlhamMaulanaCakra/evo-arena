import type { SceneManager } from '../scene/sceneManager.ts';
import type { DamagePopup, WorldHpBarView } from '../types.ts';

/** High-FPS 2D canvas overlay projecting 3D hit numbers, diegetic enemy HP bars, trait badges, and wind-up cues. */
export class DamageNumbersOverlay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;
  private resizeObs: ResizeObserver;

  constructor(container: HTMLElement) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'damage-overlay';
    this.ctx = this.canvas.getContext('2d')!;
    container.appendChild(this.canvas);
    this.resize();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  render(
    popups: readonly DamagePopup[],
    hpBars: readonly WorldHpBarView[],
    scene: SceneManager
  ): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    // 1) Diegetic world-space enemy HP bars, trait badges, lock chevron, & wind-up bars
    if (hpBars.length > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const b of hpBars) {
        const proj = scene.worldToScreen(b.x, b.y, b.z);
        if (!proj.visible) continue;
        const barW = b.isBonusAlpha ? 52 : b.isElite ? 46 : 38;
        const barH = b.isElite || b.isBonusAlpha ? 6 : 5;
        const x = proj.sx - barW / 2;
        const y = proj.sy - 6;
        const ratio = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));

        // Background track
        ctx.fillStyle = 'rgba(10, 6, 18, 0.85)';
        ctx.fillRect(x - 1, y - 1, barW + 2, barH + 2);

        // Border highlight for Tandem / Locked / Elite
        if (b.isTandem) {
          ctx.strokeStyle = '#ffd166';
          ctx.lineWidth = 1.4;
          ctx.strokeRect(x - 1.5, y - 1.5, barW + 3, barH + 3);
        } else if (b.isLocked) {
          ctx.strokeStyle = '#5ce1e6';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(x - 1.2, y - 1.2, barW + 2.4, barH + 2.4);
        }

        // Fill bar
        ctx.fillStyle = b.isBonusAlpha
          ? '#ffd166'
          : b.isElite
            ? '#ff9f1c'
            : '#ff4d6d';
        ctx.fillRect(x, y, barW * ratio, barH);

        // Firing wind-up charge bar right underneath HP bar
        if (b.windupProgress > 0) {
          ctx.fillStyle = 'rgba(15, 10, 26, 0.8)';
          ctx.fillRect(x, y + barH + 2, barW, 3);
          ctx.fillStyle = b.windupProgress > 0.72 ? '#ffe066' : '#5ce1e6';
          ctx.fillRect(x, y + barH + 2, barW * b.windupProgress, 3);
        }

        // Trait badge above HP bar
        if (b.traits || b.isLocked) {
          ctx.font = 'bold 11px system-ui, sans-serif';
          const tag = b.isLocked ? `▾ ${b.traits}`.trim() : b.traits;
          ctx.fillStyle = b.isLocked ? '#5ce1e6' : '#ffd166';
          ctx.fillText(tag, proj.sx, y - 2);
        }
      }
    }

    // 2) Floating damage numbers / crits / jackpots
    if (popups.length === 0) return;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const p of popups) {
      const proj = scene.worldToScreen(p.x, p.y, p.z);
      if (!proj.visible) continue;
      const t = Math.min(1, p.age / Math.max(0.05, p.duration));
      const popScale = t < 0.14 ? 0.65 + (t / 0.14) * 0.62 : 1.27 - (t - 0.14) * 0.35;
      const alpha = t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);

      const sx = proj.sx + p.vx * t * 1.4;
      const sy = proj.sy + p.vy * t + 32 * t * t;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(sx, sy);
      ctx.scale(popScale, popScale);

      let text = `${Math.round(p.amount)}`;
      let color = '#e8f9ff';
      let fontSize = 14;
      let strokeColor = 'rgba(11, 8, 20, 0.92)';

      if (p.kind === 'crit') {
        text = `${Math.round(p.amount)}✦`;
        color = '#ffd166';
        fontSize = 19;
      } else if (p.kind === 'overcrit') {
        text = p.label ? `${p.label} ${Math.round(p.amount)}✦✦` : `${Math.round(p.amount)}✦✦`;
        color = '#ff7b29';
        fontSize = 23;
        strokeColor = 'rgba(30, 6, 18, 0.96)';
      } else if (p.kind === 'dot') {
        color = '#72ef72';
        fontSize = 12;
      } else if (p.kind === 'tandem') {
        text = p.label ?? 'TANDEM!';
        color = '#ffd166';
        fontSize = 15;
      } else if (p.kind === 'chest') {
        text = p.label ?? `+${p.amount}`;
        color = '#ffe57f';
        fontSize = 16;
      } else if (p.kind === 'heal') {
        text = `+${Math.round(p.amount)} HP`;
        color = '#ff6b9e';
        fontSize = 14;
      }

      ctx.font = `900 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = strokeColor;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = color;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }

  dispose(): void {
    this.resizeObs.disconnect();
    this.canvas.remove();
  }
}
