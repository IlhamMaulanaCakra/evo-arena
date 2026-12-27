import { HERO_META } from '../engine/constants.ts';
import type { UISnapshot } from '../types.ts';

/**
 * Minimalist Hades-style floating corner HUD.
 * Control buttons live inside a persistent shell so live stat updates never drop clicks!
 */
export class HudView {
  private stageHudEl: HTMLElement;
  private actions: {
    onToggleAutoAim: () => void;
    onToggleAutoFire: () => void;
    onToggleMute: () => void;
    onToggleBgm: () => void;
    onTogglePause: () => void;
    onToggleGrimoire: () => void;
    onCycleStance: () => void;
  };
  private grimoireOpen = false;
  private lastLeftKey = '';
  private lastRightKey = '';
  private lastCenterKey = '';
  private lastCompKey = '';
  private lastHintsKey = '';

  constructor(stageHudEl: HTMLElement, actions: HudView['actions']) {
    this.stageHudEl = stageHudEl;
    this.actions = actions;

    this.stageHudEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button[data-act]') as HTMLButtonElement | null;
      if (!btn) return;
      btn.blur();
      const act = btn.dataset.act;
      if (act === 'autoaim') this.actions.onToggleAutoAim();
      else if (act === 'autofire') this.actions.onToggleAutoFire();
      else if (act === 'mute') this.actions.onToggleMute();
      else if (act === 'bgm') this.actions.onToggleBgm();
      else if (act === 'pause') this.actions.onTogglePause();
      else if (act === 'grimoire') this.actions.onToggleGrimoire();
      else if (act === 'stance') this.actions.onCycleStance();
    });
  }

  setGrimoireOpen(open: boolean): void {
    this.grimoireOpen = open;
    const grimBtn = this.stageHudEl.querySelector('#btn-grimoire') as HTMLButtonElement | null;
    if (grimBtn) grimBtn.classList.toggle('active', open);
  }

  private ensureShell(): void {
    if (this.stageHudEl.dataset.wired) return;
    this.stageHudEl.dataset.wired = '1';
    this.stageHudEl.innerHTML = `
      <div id="hud-tl" class="hud-corner top-left"></div>
      <div id="hud-tr" class="hud-corner top-right">
        <div id="hud-tr-stats" class="hud-tr-stats"></div>
        <div class="hud-micro-btns">
          <button data-act="autoaim" id="btn-autoaim" class="micro-btn active" title="Bidik Otomatis (E)">BIDIK: AUTO</button>
          <button data-act="autofire" id="btn-autofire" class="micro-btn active" title="Tembak Otomatis (F)">TEMBAK: AUTO</button>
          <button data-act="grimoire" id="btn-grimoire" class="micro-btn" title="Kitab Evolusi (Tab)">◈ Kitab</button>
          <button data-act="bgm" id="btn-bgm" class="micro-btn active" title="Musik Latar">♫</button>
          <button data-act="mute" id="btn-mute" class="micro-btn active" title="Efek Suara">🔊</button>
          <button data-act="pause" id="btn-pause" class="micro-btn" title="Jeda (P / Esc)">❚❚</button>
        </div>
      </div>
      <div id="hud-center" class="hud-top-center"></div>
      <div id="hud-bl" class="hud-corner bottom-left"></div>
      <div id="hud-hints" class="hud-bottom-center"></div>
    `;
  }

  render(snap: UISnapshot): void {
    this.ensureShell();

    const isTitle = snap.phase === 'title';
    this.stageHudEl.classList.toggle('hud-hidden', isTitle);
    if (isTitle) return;

    // Persistent button states (updated in place without re-creating DOM)
    const aimBtn = this.stageHudEl.querySelector('#btn-autoaim') as HTMLButtonElement | null;
    if (aimBtn) {
      aimBtn.classList.toggle('active', snap.autoAim);
      const t = snap.autoAim ? 'BIDIK: AUTO' : 'BIDIK: MANUAL';
      if (aimBtn.textContent !== t) aimBtn.textContent = t;
    }
    const fireBtn = this.stageHudEl.querySelector('#btn-autofire') as HTMLButtonElement | null;
    if (fireBtn) {
      fireBtn.classList.toggle('active', snap.autoFire);
      const t = snap.autoFire ? 'TEMBAK: AUTO' : 'TEMBAK: MANUAL';
      if (fireBtn.textContent !== t) fireBtn.textContent = t;
    }
    const grimBtn = this.stageHudEl.querySelector('#btn-grimoire') as HTMLButtonElement | null;
    if (grimBtn) grimBtn.classList.toggle('active', this.grimoireOpen);
    const bgmBtn = this.stageHudEl.querySelector('#btn-bgm') as HTMLButtonElement | null;
    if (bgmBtn) bgmBtn.classList.toggle('active', snap.bgmEnabled);
    const muteBtn = this.stageHudEl.querySelector('#btn-mute') as HTMLButtonElement | null;
    if (muteBtn) {
      muteBtn.classList.toggle('active', !snap.muted);
      const t = snap.muted ? '🔇' : '🔊';
      if (muteBtn.textContent !== t) muteBtn.textContent = t;
    }
    const pauseBtn = this.stageHudEl.querySelector('#btn-pause') as HTMLButtonElement | null;
    if (pauseBtn) {
      pauseBtn.classList.toggle('active', snap.phase === 'paused');
      const t = snap.phase === 'paused' ? '▶' : '❚❚';
      if (pauseBtn.textContent !== t) pauseBtn.textContent = t;
    }

    // 1) Top-Left Cluster: HP, Segel, Graze/Dash micro-bars, Esensi, Relics
    const dashPct = Math.round((1 - snap.dashCooldownRatio) * 100);
    const chargePct = Math.round(snap.bombCharge * 100);
    const leftKey = `${snap.hp}/${snap.maxHp}|${snap.bombs}/${snap.maxBombs}|${chargePct}|${dashPct}|${snap.essence}|${snap.grazeCount}|${snap.ownedRelics.length}|${snap.bonusAlphaActive}`;
    if (leftKey !== this.lastLeftKey) {
      this.lastLeftKey = leftKey;
      const tl = this.stageHudEl.querySelector('#hud-tl');
      if (tl) {
        const hearts = Array.from({ length: snap.maxHp }, (_, i) =>
          i < snap.hp ? '<span class="heart full">♥</span>' : '<span class="heart empty">♡</span>'
        ).join('');
        const bombPips = Array.from({ length: snap.maxBombs }, (_, i) =>
          `<span class="bomb-pip ${i < snap.bombs ? 'ready' : ''}"></span>`
        ).join('');
        const relicsHtml =
          snap.ownedRelics.length > 0
            ? `<div class="hud-relics">${snap.ownedRelics
                .map(
                  (r) =>
                    `<span class="relic-chip" style="border-color:${r.accentColor};color:${r.accentColor}">${r.title}</span>`
                )
                .join('')}</div>`
            : '';
        const alphaHtml = snap.bonusAlphaActive
          ? `<div class="bonus-alpha-pill">★ ALPHA BONUS — Peti Emas!</div>`
          : '';
        tl.innerHTML = `
          <div class="hud-vital-card">
            <div class="hearts">${hearts}</div>
            <div class="hud-sub-row">
              <div class="segel-wrap">
                <span class="mini-lbl">SEGEL</span>
                <div class="bomb-pips">${bombPips}</div>
              </div>
              <span class="ess-badge">◈ ${snap.essence}</span>
            </div>
            <div class="micro-bars-row">
              <div class="mb-item">
                <span>GRZ ${snap.grazeCount}</span>
                <div class="mini-bar"><div class="mini-fill cyan" style="width:${chargePct}%"></div></div>
              </div>
              <div class="mb-item">
                <span>DASH</span>
                <div class="mini-bar"><div class="mini-fill gold" style="width:${dashPct}%"></div></div>
              </div>
            </div>
          </div>
          ${relicsHtml}
          ${alphaHtml}
        `;
      }
    }

    // 2) Top-Right Cluster: Wave badge, Score, Pulsing Combo
    const rightKey = `${snap.generation}|${snap.isBossWave}|${snap.endlessMode}|${snap.enemiesRemaining}|${snap.score}|${snap.comboMult.toFixed(1)}|${snap.comboLabel}`;
    if (rightKey !== this.lastRightKey) {
      this.lastRightKey = rightKey;
      const tr = this.stageHudEl.querySelector('#hud-tr-stats');
      if (tr) {
        const waveBadge = snap.isBossWave
          ? `<span class="wave-badge boss">GEN ${snap.generation} • BOSS</span>`
          : snap.endlessMode
            ? `<span class="wave-badge endless">JURANG ${snap.generation}</span>`
            : `<span class="wave-badge">GEN ${snap.generation}/${snap.maxCampaignGen}</span>`;
        const comboClass = snap.comboMult >= 5 ? 'overdrive' : snap.comboMult >= 3 ? 'hot' : snap.comboMult > 1 ? 'warm' : '';
        tr.innerHTML = `
          <div class="tr-row">
            ${waveBadge}
            <span class="enemy-count" title="Musuh tersisa">☠ ${snap.enemiesRemaining}</span>
          </div>
          <div class="tr-row score-row">
            <span class="combo-pill ${comboClass}">×${snap.comboMult.toFixed(1)}</span>
            <span class="score-num">${snap.score.toLocaleString('id-ID')}</span>
          </div>
        `;
      }
    }

    // 3) Top-Center: Boss HP Banner & concise Toast
    const centerKey = `${snap.boss?.hp ?? 0}|${snap.boss?.phase ?? 0}|${snap.boss?.title ?? ''}|${snap.toastMessage ?? ''}`;
    if (centerKey !== this.lastCenterKey) {
      this.lastCenterKey = centerKey;
      const c = this.stageHudEl.querySelector('#hud-center');
      if (c) {
        const bossHtml = snap.boss
          ? `<div class="boss-banner phase-${snap.boss.phase}">
              <div class="boss-title">${snap.boss.title}</div>
              <div class="boss-spell">${snap.boss.spellCard}</div>
              <div class="boss-hp-wrap">
                <div class="boss-hp-fill" style="width:${Math.max(0, (snap.boss.hp / snap.boss.maxHp) * 100)}%"></div>
              </div>
              <div class="boss-hp-num">${snap.boss.hp} / ${snap.boss.maxHp} • Fase ${snap.boss.phase}/2</div>
            </div>`
          : '';
        const toastHtml = snap.toastMessage ? `<div class="toast-msg">${snap.toastMessage}</div>` : '';
        c.innerHTML = `${bossHtml}${toastHtml}`;
      }
    }

    // 4) Bottom-Left: Sleek compact Rekan AI pill
    const compPct = Math.round(snap.companionStamina * 100);
    const compName = HERO_META[snap.companionHero].name;
    const compKey = `${compName}|${compPct}|${snap.companionEffectiveStance}|${snap.companionRecovering ? snap.companionRecoverySec.toFixed(1) : '0'}|${snap.tandemTargetName ?? ''}`;
    if (compKey !== this.lastCompKey) {
      this.lastCompKey = compKey;
      const bl = this.stageHudEl.querySelector('#hud-bl');
      if (bl) {
        bl.innerHTML = `
          <div class="companion-pill ${snap.companionRecovering ? 'recovering' : ''}">
            <div class="cp-top">
              <span class="comp-name">✦ ${compName}</span>
              <button data-act="stance" class="stance-btn" title="Tekan Q untuk ganti sikap">Q: ${snap.companionEffectiveStance}</button>
            </div>
            <div class="comp-bar"><div class="comp-fill" style="width:${snap.companionRecovering ? 100 : compPct}%"></div></div>
            <div class="comp-foot">
              ${
                snap.companionRecovering
                  ? `Pemulihan Aether (${snap.companionRecoverySec.toFixed(1)} dtk)`
                  : snap.tandemTargetName
                    ? `Tandem → <b class="gold">${snap.tandemTargetName}</b> (100% Crit)`
                    : `Daya Tahan ${compPct}%`
              }
            </div>
          </div>
        `;
      }
    }

    // 5) Bottom-Center: Auto-fading Gen 1 control hints
    const showHints =
      snap.generation === 1 &&
      snap.phase === 'playing' &&
      (!snap.onboarding.moved || !snap.onboarding.focused || !snap.onboarding.dashed);
    const hintsKey = `${showHints}|${snap.onboarding.moved}|${snap.onboarding.focused}|${snap.onboarding.dashed}`;
    if (hintsKey !== this.lastHintsKey) {
      this.lastHintsKey = hintsKey;
      const hEl = this.stageHudEl.querySelector('#hud-hints');
      if (hEl) {
        hEl.innerHTML = showHints
          ? `<div class="hint-bar">
              <span class="${snap.onboarding.moved ? 'done' : ''}">WASD Gerak</span>
              <span class="${snap.onboarding.focused ? 'done' : ''}">Shift Fokus</span>
              <span class="${snap.onboarding.dashed ? 'done' : ''}">Space Dash</span>
              <span>E Auto-Bidik</span>
              <span>F Auto-Tembak</span>
              <span>C Segel</span>
              <span>Tab Kitab</span>
            </div>`
          : '';
      }
    }
  }
}
